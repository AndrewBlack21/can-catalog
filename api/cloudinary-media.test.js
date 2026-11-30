import test from "node:test";
import assert from "node:assert/strict";
import { isPublicIdInsideFolder, validateUploadInput } from "./cloudinary-media.js";

test("accepts supported product image formats within 5 MB", () => {
  assert.equal(validateUploadInput(1024, "image/jpeg").resourceType, "image");
  assert.equal(validateUploadInput(1024, "webp").resourceType, "image");
});

test("accepts supported product video formats within 200 MB", () => {
  assert.equal(validateUploadInput(1024, "video/mp4").resourceType, "video");
  assert.equal(validateUploadInput(1024, "webm").resourceType, "video");
});

test("rejects unsupported formats and invalid sizes", () => {
  assert.throws(() => validateUploadInput(1024, "image/gif"), /Formato não permitido/);
  assert.throws(() => validateUploadInput(0, "image/png"), /Tamanho do arquivo inválido/);
  assert.throws(() => validateUploadInput(5 * 1024 * 1024 + 1, "image/jpeg"), /5 MB/);
  assert.throws(() => validateUploadInput(200 * 1024 * 1024 + 1, "video/mp4"), /200 MB/);
});

test("site uploads accept only supported images up to 5 MB", () => {
  assert.equal(validateUploadInput(1024, "image/avif", "image").resourceType, "image");
  assert.throws(() => validateUploadInput(1024, "video/mp4", "image"), /imagem/);
});

test("Cloudinary deletion is restricted to the exact CAN folder", () => {
  const folder = "can-group/products/123e4567-e89b-12d3-a456-426614174000";
  assert.equal(isPublicIdInsideFolder(`${folder}/asset_01`, folder), true);
  assert.equal(isPublicIdInsideFolder("can-group/products-other/asset_01", folder), false);
  assert.equal(isPublicIdInsideFolder("other-company/asset_01", folder), false);
  assert.equal(isPublicIdInsideFolder(`${folder}/../outside`, folder), false);
  assert.equal(isPublicIdInsideFolder(`${folder}\\outside`, folder), false);
});
