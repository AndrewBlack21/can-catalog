import { useEffect, useState } from "react";
import { ArrowLeft, MessageCircle, ChevronLeft, ChevronRight, ExternalLink } from "lucide-react";
import { Link, useParams } from "react-router-dom";
import Header from "../../components/Header.jsx";
import Footer from "../../components/Footer.jsx";
import { supabase, isSupabaseConfigured } from "../../lib/supabase.js";
import { formatCurrency } from "../../utils/formatCurrency.js";
import { productWhatsAppUrl, paymentWhatsAppUrl } from "../../utils/whatsapp.js";
import { productMediaUrl } from "../../utils/productMediaUrl.js";
import { getInfinitePayUrl } from "../../utils/infinitePay.js";
import ProductOptionsSelector, { calculateOptionPrice, getDefaultOption } from "./ProductOptionsSelector.jsx";
import "../../styles/infinitepay.css";
import "../../styles/product-options.css";

export default function ProductPage() {
  const { slug } = useParams();
  const [product, setProduct] = useState(null);
  const [options, setOptions] = useState([]);
  const [selection, setSelection] = useState(null);
  const [customization, setCustomization] = useState("");
  const [customName, setCustomName] = useState("");
  const [customColor, setCustomColor] = useState("");
  const [loading, setLoading] = useState(true);
  const [mediaIndex, setMediaIndex] = useState(0);

  useEffect(() => {
    let active = true;
    async function load() {
      if (!isSupabaseConfigured) { setLoading(false); return; }
      const { data, error } = await supabase.from("products")
        .select("id,name,slug,description,price,price_mode,availability,customization_enabled,available_colors,infinitepay_product_url,product_images(id,storage_path,cloudinary_url,cloudinary_resource_type,media_type,sort_order,alt_text)")
        .eq("slug", slug).eq("published", true).maybeSingle();
      if (!active) return;
      if (error || !data) { setProduct(null); setLoading(false); return; }
      setProduct(data); setMediaIndex(0); setCustomName(""); setCustomization(""); setCustomColor(data.available_colors?.[0] || "");
      const { data: optionData } = await supabase.from("product_options")
        .select("id,name,option_type,price,discount_type,discount_value,customization_fields,product_option_items(id,name,min_quantity,max_quantity,sort_order)")
        .eq("product_id", data.id).eq("active", true).order("sort_order");
      if (!active) return;
      const availableOptions = (optionData || []).map(option => ({
        ...option,
        product_option_items: [...(option.product_option_items || [])].sort((a,b) => a.sort_order - b.sort_order)
      }));
      const previewOptions = data.name?.toLowerCase().includes("topo de lápis")
        ? [...availableOptions, ...(availableOptions.some(option => option.option_type === "single") ? [] : [{
            id: "preview-avulso-topo-lapis", name: "Avulso (teste)", option_type: "single",
            price: 8, discount_type: null, discount_value: null, customization_fields: [],
            product_option_items: [], preview_only: true
          }])]
        : availableOptions;
      setOptions(previewOptions);
      const defaultOption = getDefaultOption(previewOptions);
      if (defaultOption) {
        setSelection({ option: defaultOption, items: {}, customization: {}, total: calculateOptionPrice(defaultOption), isValid: defaultOption.option_type !== "kit" && !(defaultOption.customization_fields || []).some(field => field.required) });
      } else setSelection(null);
      setLoading(false);
    }
    void load();
    return () => { active = false; };
  }, [slug]);

  const media = [...(product?.product_images || [])].filter(item => item.cloudinary_url || (typeof item.storage_path === "string" && /^https?:\/\//i.test(item.storage_path))).sort((a, b) => (a.sort_order || 0) - (b.sort_order || 0));
  const currentMedia = media[mediaIndex];
  const hasOptions = options.length > 0;
  const infinitePayUrl = hasOptions ? null : getInfinitePayUrl(product?.infinitepay_product_url);
  const mediaUrl = productMediaUrl(currentMedia, 1200);
  const currentIsVideo = currentMedia?.media_type === "video" || currentMedia?.cloudinary_resource_type === "video" || /\.(mp4|webm)(\?|$)/i.test(currentMedia?.cloudinary_url || currentMedia?.storage_path || "");
  const moveMedia = (direction) => setMediaIndex(index => (index + direction + media.length) % media.length);
  const selectedPrice = selection?.total ?? (product?.price_mode === "quote" ? null : product?.price);
  const freeCustomization = { quantity: 1, customization: { nome: customName, cor: customColor } };
  const freeCustomizationValid = !product?.customization_enabled || (customName.trim().length > 0 && (!product?.available_colors?.length || !!customColor));

  return (
    <>
      <Header />
      <main className="detail-main">
        <Link to="/" className="back-link"><ArrowLeft size={16} /> Voltar ao catálogo</Link>
        {loading ? <p>Carregando produto...</p> : !product ? (
          <div className="empty-state"><h2>Produto não encontrado</h2><p>Este produto pode não estar publicado no momento.</p></div>
        ) : (
          <div className="detail-layout">
            <div className="product-detail-gallery">
              <div className="product-detail-stage">
                {mediaUrl ? (currentIsVideo ? <video src={mediaUrl} controls playsInline /> : <img src={mediaUrl} alt={currentMedia?.alt_text || product.name} />) : (
                  <div className="image-placeholder"><span>CAN</span><small>FOTO DO PRODUTO</small></div>
                )}
                {media.length > 1 && <>
                  <button type="button" className="product-gallery-arrow previous" aria-label="Mídia anterior" onClick={() => moveMedia(-1)}><ChevronLeft size={20}/></button>
                  <button type="button" className="product-gallery-arrow next" aria-label="Próxima mídia" onClick={() => moveMedia(1)}><ChevronRight size={20}/></button>
                  <span className="product-gallery-count">{mediaIndex + 1}/{media.length}</span>
                </>}
              </div>
              {media.length > 1 && <div className="product-gallery-thumbnails">{media.map((item,index) => {
                const url=productMediaUrl(item, 180);
                return <button type="button" key={item.id || item.storage_path} className={index===mediaIndex ? "active" : ""} onClick={()=>setMediaIndex(index)} aria-label={`Ver mídia ${index+1}`}>{item.media_type==="video" ? <span>VÍDEO</span> : <img src={url} alt=""/>}</button>;
              })}</div>}
            </div>
            <div className="detail-copy">
              <span className="eyebrow">CAN GROUP / PRODUTO</span>
              <h1>{product.name}</h1>
              <p>{product.description}</p>
              <div className="detail-price">{product.price_mode === "quote" && !hasOptions ? "Preço sob consulta" : selectedPrice == null ? "Preço sob consulta" : formatCurrency(selectedPrice)}</div>
              <span className="availability-text">{product.availability === "made_to_order" ? "Produzido sob encomenda" : product.availability === "unavailable" ? "Indisponível" : "Disponível"}</span>
              {product.available_colors?.length > 0 && !hasOptions && <div className="detail-colors product-detail-color-picker"><strong>Escolha a cor</strong><div role="group" aria-label="Cores disponíveis">{product.available_colors.map(color=><button type="button" key={color} className={customColor === color ? "selected" : ""} aria-pressed={customColor === color} onClick={()=>setCustomColor(color)}>{color}</button>)}</div></div>}
              {hasOptions && <ProductOptionsSelector key={product.id} options={options} availableColors={product.available_colors || []} customizationEnabled={product.customization_enabled} onChange={setSelection}/>}
              {!hasOptions && product.customization_enabled && <p className="product-options-not-configured">As opções de compra avulsa e kit ainda não foram configuradas para este produto. Você pode informar a personalização e solicitar um orçamento pelo WhatsApp.</p>}
              {!hasOptions && product.customization_enabled && <div className="custom-field product-detail-custom-fields"><label>Nome para personalizar<input value={customName} onChange={event=>setCustomName(event.target.value)} placeholder="Digite o nome"/></label><label>Observações adicionais<textarea value={customization} onChange={e=>setCustomization(e.target.value)} placeholder="Informe outros detalhes..." rows={3}/></label></div>}
              {product.availability !== "unavailable" && infinitePayUrl && <>
                <a className="infinitepay-button detail-infinitepay-cta" href={infinitePayUrl} target="_blank" rel="noopener noreferrer"><span className="infinitepay-button-mark" aria-hidden="true">i</span> Comprar pela InfinitePay <ExternalLink size={15}/></a>
                <a className={`button button-dark detail-cta${!freeCustomizationValid ? " is-disabled" : ""}`} href={freeCustomizationValid ? paymentWhatsAppUrl(product, customization, freeCustomization) : undefined} aria-disabled={!freeCustomizationValid} onClick={event=>{if(!freeCustomizationValid) event.preventDefault();}} target="_blank" rel="noreferrer"><MessageCircle size={18}/> {freeCustomizationValid ? "Já realizei o pagamento — enviar dados pelo WhatsApp" : "Informe o nome para continuar"}</a>
              </>}
              {product.availability !== "unavailable" && hasOptions && !selection?.isValid && <button type="button" className="button button-dark detail-cta" disabled><MessageCircle size={18}/> Complete a seleção para continuar</button>}
              {product.availability !== "unavailable" && (hasOptions ? !!selection?.isValid : !infinitePayUrl && freeCustomizationValid) && <a className="button button-dark detail-cta" href={productWhatsAppUrl(product, customization, hasOptions ? selection : freeCustomization)} target="_blank" rel="noreferrer"><MessageCircle size={18}/> {hasOptions ? "Solicitar orçamento pelo WhatsApp" : "Consultar via WhatsApp"}</a>}
              {product.availability !== "unavailable" && !hasOptions && !infinitePayUrl && product.customization_enabled && !freeCustomizationValid && <button type="button" className="button button-dark detail-cta" disabled><MessageCircle size={18}/> Informe o nome para continuar</button>}
              <small className="detail-disclaimer">Disponibilidade final, personalização e prazo de produção serão confirmados no atendimento. Pagamentos pela InfinitePay serão conferidos antes da preparação do pedido.</small>
            </div>
          </div>
        )}
      </main>
      <Footer />
    </>
  );
}
