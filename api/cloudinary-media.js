import { createHash } from "node:crypto";
import { createClient } from "@supabase/supabase-js";

const CLOUD_NAME = process.env.CLOUDINARY_CLOUD_NAME;
const API_KEY = process.env.CLOUDINARY_API_KEY;
const API_SECRET = process.env.CLOUDINARY_API_SECRET;
const UPLOAD_PRESET = process.env.CLOUDINARY_SIGNED_UPLOAD_PRESET;
const SUPABASE_URL = process.env.VITE_SUPABASE_URL;
const SUPABASE_ANON_KEY = process.env.VITE_SUPABASE_ANON_KEY;

const IMAGE_FORMATS = new Set(["jpg", "jpeg", "png", "webp", "avif"]);
const VIDEO_FORMATS = new Set(["mp4", "webm"]);
const IMAGE_MAX_BYTES = 5 * 1024 * 1024;
const VIDEO_MAX_BYTES = 200 * 1024 * 1024;
const UUID_PATTERN = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

class HttpError extends Error {
  constructor(status, message) {
    super(message);
    this.status = status;
  }
}

export function validateUploadInput(fileSize, fileType, expectedType = "product") {
  const size = Number(fileSize);
  const type = String(fileType || "").toLowerCase().split(";")[0].trim();
  if (!Number.isSafeInteger(size) || size <= 0) {
    throw new HttpError(400, "Tamanho do arquivo inválido.");
  }

  const image = expectedType === "image" || type.startsWith("image/") || IMAGE_FORMATS.has(type);
  const allowedImageTypes = new Set(["image/jpeg", "image/png", "image/webp", "image/avif", ...IMAGE_FORMATS]);
  const allowedVideoTypes = new Set(["video/mp4", "video/webm", ...VIDEO_FORMATS]);

  if (expectedType === "image" && !allowedImageTypes.has(type)) {
    throw new HttpError(400, "Envie uma imagem JPG, PNG, WebP ou AVIF.");
  }
  if (expectedType === "product" && !allowedImageTypes.has(type) && !allowedVideoTypes.has(type)) {
    throw new HttpError(400, "Formato não permitido. Use JPG, PNG, WebP, AVIF, MP4 ou WebM.");
  }

  const isVideo = expectedType === "product" && allowedVideoTypes.has(type);
  const maxBytes = isVideo ? VIDEO_MAX_BYTES : IMAGE_MAX_BYTES;
  if (size > maxBytes) {
    throw new HttpError(400, isVideo ? "O vídeo excede o limite de 200 MB." : "A imagem excede o limite de 5 MB.");
  }
  return { resourceType: isVideo ? "video" : "image", maxBytes };
}

export function isPublicIdInsideFolder(publicId, folder) {
  if (typeof publicId !== "string" || typeof folder !== "string") return false;
  if (!publicId.startsWith(`${folder}/`)) return false;
  const suffix = publicId.slice(folder.length + 1);
  return Boolean(suffix) && !suffix.startsWith("/") && !suffix.includes("..") && !suffix.includes("\\") && !/[?#]/.test(suffix);
}

function signParams(params) {
  const payload = Object.keys(params)
    .sort()
    .map((key) => `${key}=${params[key]}`)
    .join("&");
  return createHash("sha1").update(payload + API_SECRET).digest("hex");
}

async function requireCatalogAdmin(req) {
  const authorization = req.headers.authorization || "";
  const token = authorization.startsWith("Bearer ") ? authorization.slice(7) : "";
  if (!token || !SUPABASE_URL || !SUPABASE_ANON_KEY) {
    throw new HttpError(401, "Sessão administrativa inválida.");
  }

  const client = createClient(SUPABASE_URL, SUPABASE_ANON_KEY, {
    global: { headers: { Authorization: `Bearer ${token}` } },
    auth: { persistSession: false, autoRefreshToken: false },
  });
  const { data: userData, error: userError } = await client.auth.getUser(token);
  if (userError || !userData.user) throw new HttpError(401, "Sessão expirada. Entre novamente.");

  const { data: admin, error: adminError } = await client
    .from("catalog_admins")
    .select("user_id")
    .eq("user_id", userData.user.id)
    .maybeSingle();

  if (adminError || !admin) throw new HttpError(403, "Acesso restrito aos administradores da CAN Group.");
  return { user: userData.user, client };
}

async function requireProduct(client, productId) {
  if (!UUID_PATTERN.test(productId || "")) throw new HttpError(400, "Produto inválido.");
  const { data, error } = await client.from("products").select("id").eq("id", productId).maybeSingle();
  if (error) throw new HttpError(500, "Não foi possível validar o produto.");
  if (!data) throw new HttpError(404, "Produto não encontrado.");
}

async function getCloudinaryAsset(publicId, resourceType) {
  const encodedId = publicId.split("/").map(encodeURIComponent).join("/");
  const response = await fetch(
    `https://api.cloudinary.com/v1_1/${CLOUD_NAME}/resources/${resourceType}/upload/${encodedId}`,
    { headers: { Authorization: `Basic ${Buffer.from(`${API_KEY}:${API_SECRET}`).toString("base64")}` } }
  );
  const data = await response.json().catch(() => ({}));
  if (response.status === 404) throw new HttpError(404, "Arquivo não encontrado no Cloudinary.");
  if (!response.ok) throw new HttpError(502, data.error?.message || "Não foi possível validar o arquivo no Cloudinary.");
  return data;
}

async function destroyCloudinaryAsset(publicId, resourceType) {
  const timestamp = Math.floor(Date.now() / 1000);
  const signature = signParams({ public_id: publicId, timestamp });
  const body = new URLSearchParams({ public_id: publicId, timestamp: String(timestamp), api_key: API_KEY, signature });
  const response = await fetch(`https://api.cloudinary.com/v1_1/${CLOUD_NAME}/${resourceType}/destroy`, {
    method: "POST",
    headers: { "Content-Type": "application/x-www-form-urlencoded" },
    body,
  });
  const result = await response.json().catch(() => ({}));
  if (!response.ok || (result.result !== "ok" && result.result !== "not found")) {
    throw new HttpError(502, result.error?.message || "O Cloudinary não conseguiu remover o arquivo.");
  }
  return result.result;
}

async function verifyAsset({ publicId, resourceType, folder, expectedType, maxBytes }) {
  if (!["image", "video"].includes(resourceType) || !isPublicIdInsideFolder(publicId, folder)) {
    throw new HttpError(400, "O arquivo não pertence ao diretório autorizado.");
  }
  const asset = await getCloudinaryAsset(publicId, resourceType);
  const format = String(asset.format || "").toLowerCase();
  const allowedFormats = expectedType === "image" ? IMAGE_FORMATS : resourceType === "video" ? VIDEO_FORMATS : IMAGE_FORMATS;
  const validType = expectedType === "image" ? resourceType === "image" : true;
  if (!validType || !allowedFormats.has(format) || !Number.isSafeInteger(asset.bytes) || asset.bytes <= 0 || asset.bytes > maxBytes) {
    await destroyCloudinaryAsset(publicId, resourceType).catch(() => {});
    throw new HttpError(400, "O arquivo enviado não atende aos formatos ou limites permitidos e foi descartado.");
  }
  return { secureUrl: asset.secure_url, resourceType: asset.resource_type, bytes: asset.bytes, format };
}

export default async function handler(req, res) {
  if (req.method !== "POST") {
    res.setHeader("Allow", "POST");
    return res.status(405).json({ error: "Método não permitido." });
  }

  try {
    const { client } = await requireCatalogAdmin(req);
    if (!CLOUD_NAME || !API_KEY || !API_SECRET || !UPLOAD_PRESET) {
      throw new HttpError(500, "Configure as credenciais Cloudinary e CLOUDINARY_SIGNED_UPLOAD_PRESET na Vercel.");
    }

    const { action, productId, mediaId, publicId, resourceType, fileSize, fileType, siteAsset } = req.body || {};

    if (action === "sign-upload" || action === "sign-hero-upload" || action === "sign-background-upload") {
      const isSiteImage = action !== "sign-upload";
      const policy = validateUploadInput(fileSize, fileType, isSiteImage ? "image" : "product");
      let folder;
      if (isSiteImage) {
        folder = action === "sign-hero-upload" ? "can-group/site/hero" : "can-group/site/background";
      } else {
        await requireProduct(client, productId);
        folder = `can-group/products/${productId}`;
      }

      const timestamp = Math.floor(Date.now() / 1000);
      const params = { folder, timestamp, upload_preset: UPLOAD_PRESET };
      const signature = signParams(params);
      return res.status(200).json({ cloudName: CLOUD_NAME, apiKey: API_KEY, timestamp, folder, uploadPreset: UPLOAD_PRESET, signature, resourceType: policy.resourceType });
    }

    if (action === "verify-upload") {
      await requireProduct(client, productId);
      const policy = validateUploadInput(fileSize, fileType, "product");
      if (resourceType !== policy.resourceType) throw new HttpError(400, "O tipo real da mídia não corresponde ao arquivo informado.");
      const folder = `can-group/products/${productId}`;
      const verified = await verifyAsset({ publicId, resourceType, folder, expectedType: "product", maxBytes: policy.maxBytes });
      return res.status(200).json(verified);
    }

    if (action === "verify-site-upload") {
      if (!["hero", "background"].includes(siteAsset)) throw new HttpError(400, "Destino de imagem inválido.");
      const policy = validateUploadInput(fileSize, fileType, "image");
      const folder = siteAsset === "hero" ? "can-group/site/hero" : "can-group/site/background";
      const verified = await verifyAsset({ publicId, resourceType, folder, expectedType: "image", maxBytes: policy.maxBytes });
      return res.status(200).json(verified);
    }

    if (action === "delete") {
      if (!UUID_PATTERN.test(mediaId || "")) throw new HttpError(400, "Referência de mídia inválida.");
      const { data: media, error } = await client
        .from("product_images")
        .select("id, product_id, cloudinary_public_id, cloudinary_resource_type, media_type")
        .eq("id", mediaId)
        .maybeSingle();
      if (error) throw new HttpError(500, "Não foi possível localizar a mídia no catálogo.");
      if (!media?.cloudinary_public_id) throw new HttpError(404, "Mídia Cloudinary não encontrada no catálogo.");
      const type = media.cloudinary_resource_type || media.media_type;
      const folder = `can-group/products/${media.product_id}`;
      if (!["image", "video"].includes(type) || !isPublicIdInsideFolder(media.cloudinary_public_id, folder)) {
        throw new HttpError(403, "A mídia não pertence ao diretório de produtos da CAN.");
      }
      const result = await destroyCloudinaryAsset(media.cloudinary_public_id, type);
      return res.status(200).json({ result });
    }

    if (action === "delete-orphan") {
      await requireProduct(client, productId);
      const folder = `can-group/products/${productId}`;
      if (!["image", "video"].includes(resourceType) || !isPublicIdInsideFolder(publicId, folder)) {
        throw new HttpError(403, "A mídia não pertence ao diretório autorizado do produto.");
      }
      const result = await destroyCloudinaryAsset(publicId, resourceType);
      return res.status(200).json({ result });
    }

    return res.status(400).json({ error: "Ação inválida." });
  } catch (error) {
    const status = Number.isInteger(error.status) ? error.status : 500;
    return res.status(status).json({ error: error.message || "Não foi possível concluir a operação com o Cloudinary." });
  }
}
