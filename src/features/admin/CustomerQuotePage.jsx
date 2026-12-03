import { useEffect, useMemo, useState } from 'react';
import { ArrowLeft, ImagePlus, Plus, Printer, Trash2 } from 'lucide-react';
import { useNavigate } from 'react-router-dom';
import Header from '../../components/Header.jsx';
import { supabase } from '../../lib/supabase.js';
import { formatCurrency } from '../../utils/formatCurrency.js';
import { productMediaUrl } from '../../utils/productMediaUrl.js';
import '../../styles/customer-quote.css';

const newItem = () => ({
  id: crypto.randomUUID(), source: 'catalog', productId: '', customName: '',
  dimensionCm: '', specification: '', quantity: 1, unitPrice: '', image: ''
});
const money = (value) => formatCurrency(Number(value) || 0);

export default function CustomerQuotePage() {
  const navigate = useNavigate();
  const [products, setProducts] = useState([]);
  const [customer, setCustomer] = useState('');
  const [validUntil, setValidUntil] = useState('');
  const [notes, setNotes] = useState('');
  const [items, setItems] = useState([newItem()]);
  const [discountType, setDiscountType] = useState('percent');
  const [discountValue, setDiscountValue] = useState('');
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  useEffect(() => {
    let active = true;
    async function loadProducts() {
      try {
        const { data, error: queryError } = await supabase.from('products')
          .select('id, name, product_images(*)')
          .eq('published', true)
          .order('name');
        if (queryError) throw queryError;
        if (!active) return;
        setProducts((data || []).map(product => {
          const images = [...(product.product_images || [])].sort((a, b) => (a.sort_order || 0) - (b.sort_order || 0));
          const image = images.find(media => media.cloudinary_url && media.cloudinary_resource_type !== 'video') || images.find(media => media.media_type !== 'video');
          return { ...product, image: productMediaUrl(image, 500) || '' };
        }));
        setError('');
      } catch (loadError) {
        if (active) setError(`Falha ao carregar produtos do catálogo: ${loadError?.message || 'verifique a conexão e as permissões.'} Você ainda pode adicionar um item personalizado.`);
      } finally {
        if (active) setLoading(false);
      }
    }
    void loadProducts();
    return () => { active = false; };
  }, []);

  const subtotal = useMemo(() => items.reduce((sum, item) => sum + (Number(item.unitPrice) || 0) * (Number(item.quantity) || 0), 0), [items]);
  const rawDiscount = Number(discountValue) || 0;
  const discount = Math.min(subtotal, Math.max(0, discountType === 'percent' ? subtotal * Math.min(100, rawDiscount) / 100 : rawDiscount));
  const total = Math.max(0, subtotal - discount);

  function updateItem(id, key, value) {
    setItems(current => current.map(item => item.id === id ? { ...item, [key]: value } : item));
  }
  function setSource(itemId, source) {
    setItems(current => current.map(item => item.id === itemId ? { ...item, source, productId: '', customName: '', image: '' } : item));
  }
  function handleImage(itemId, file) {
    if (!file) return;
    if (!file.type.startsWith('image/')) {
      setError('Selecione um arquivo de imagem.');
      return;
    }
    if (file.size > 5 * 1024 * 1024) {
      setError('A imagem deve ter até 5 MB.');
      return;
    }
    const reader = new FileReader();
    reader.onload = () => updateItem(itemId, 'image', String(reader.result || ''));
    reader.onerror = () => setError('Não foi possível ler a imagem selecionada.');
    reader.readAsDataURL(file);
  }

  return (
    <div className="customer-quote-page">
      <Header />
      <main className="customer-quote-shell">
        <div className="quote-toolbar">
          <button className="button button-outline" type="button" onClick={() => navigate('/adm/painel')}><ArrowLeft size={16} /> Voltar ao painel</button>
          <button className="button button-dark" type="button" onClick={() => window.print()}><Printer size={16} /> Imprimir / Salvar PDF</button>
        </div>
        <header className="quote-heading">
          <span className="eyebrow">CAN GROUP · PROPOSTA COMERCIAL</span>
          <h1>Orçamento de produtos</h1>
          <p>Monte uma proposta personalizada com medidas, especificações e valores.</p>
        </header>

        <section className="quote-panel quote-customer">
          <h2>Dados do cliente</h2>
          <div className="quote-form-grid">
            <label>Nome do cliente<input value={customer} onChange={e => setCustomer(e.target.value)} placeholder="Nome ou empresa" /></label>
            <label>Validade da proposta<input type="date" value={validUntil} onChange={e => setValidUntil(e.target.value)} /></label>
          </div>
        </section>

        <section className="quote-panel">
          <div className="quote-section-title"><h2>Produtos e medidas</h2><button className="button button-outline" type="button" onClick={() => setItems(current => [...current, newItem()])}><Plus size={16} /> Adicionar item</button></div>
          {loading && <p>Carregando produtos do catálogo…</p>}
          {!loading && !products.length && <p className="quote-muted">Nenhum produto do catálogo foi carregado. Você pode incluir itens personalizados abaixo.</p>}
          {items.map((item, index) => {
            const product = products.find(p => p.id === item.productId);
            const image = item.source === 'custom' ? item.image : product?.image;
            return <article className="quote-item" key={item.id}>
              {image ? <img className="quote-item-image" src={image} alt={item.source === 'custom' ? item.customName || 'Imagem do item personalizado' : product?.name || 'Imagem do produto'} /> : <div className="quote-item-image quote-image-placeholder"><ImagePlus size={22} /><span>CAN</span></div>}
              <div className="quote-item-fields">
                <label className="quote-source-field">Tipo de item<select value={item.source} onChange={e => setSource(item.id, e.target.value)}><option value="catalog">Produto do catálogo</option><option value="custom">Item personalizado (fora do catálogo)</option></select></label>
                {item.source === 'catalog' ? <label className="quote-product-field">Produto<select value={item.productId} onChange={e => updateItem(item.id, 'productId', e.target.value)}><option value="">Selecione do catálogo</option>{products.map(p => <option value={p.id} key={p.id}>{p.name}</option>)}</select></label> : <label className="quote-product-field">Nome do item personalizado<input value={item.customName} onChange={e => updateItem(item.id, 'customName', e.target.value)} placeholder="Ex.: peça sob medida" /></label>}
                <label>Medida (cm)<input type="number" min="0.1" step="0.1" value={item.dimensionCm} onChange={e => updateItem(item.id, 'dimensionCm', e.target.value)} placeholder="Ex.: 10" /></label>
                <label>Quantidade<input type="number" min="1" step="1" value={item.quantity} onChange={e => updateItem(item.id, 'quantity', e.target.value)} /></label>
                <label>Preço unitário (R$)<input type="number" min="0" step="0.01" value={item.unitPrice} onChange={e => updateItem(item.id, 'unitPrice', e.target.value)} placeholder="0,00" /></label>
                <label className="quote-spec-field">Especificações<input value={item.specification} onChange={e => updateItem(item.id, 'specification', e.target.value)} placeholder="Ex.: altura, largura, cor, material, acabamento..." /></label>
                {item.source === 'custom' && <label className="quote-image-upload"><span>Imagem do item (até 5 MB)</span><input type="file" accept="image/*" onChange={e => handleImage(item.id, e.target.files?.[0])} /></label>}
                <div className="quote-line-total"><span>Subtotal</span><strong>{money((Number(item.unitPrice) || 0) * (Number(item.quantity) || 0))}</strong></div>
              </div>
              {items.length > 1 && <button className="quote-remove" type="button" aria-label={`Remover item ${index + 1}`} onClick={() => setItems(current => current.filter(row => row.id !== item.id))}><Trash2 size={17} /></button>}
            </article>;
          })}
          {error && <p className="quote-error" role="alert">{error}</p>}
        </section>

        <section className="quote-panel quote-summary">
          <h2>Condição de pagamento</h2>
          <div className="quote-discount">
            <label>Desconto para pagamento à vista
              <div className="quote-discount-controls"><select value={discountType} onChange={e => setDiscountType(e.target.value)}><option value="percent">Percentual (%)</option><option value="fixed">Valor (R$)</option></select><input type="number" min="0" max={discountType === 'percent' ? 100 : undefined} step="0.01" value={discountValue} onChange={e => setDiscountValue(e.target.value)} placeholder="0" /></div>
            </label>
            <label>Observações<textarea value={notes} onChange={e => setNotes(e.target.value)} placeholder="Prazo de produção, entrega ou condições adicionais..." rows="3" /></label>
          </div>
          <div className="quote-totals"><div><span>Subtotal</span><strong>{money(subtotal)}</strong></div><div><span>Desconto à vista</span><strong>− {money(discount)}</strong></div><div className="quote-grand-total"><span>Total à vista</span><strong>{money(total)}</strong></div></div>
        </section>

        <section className="quote-print-footer"><strong>CAN GROUP</strong><span>Produtos personalizados · Orçamento sujeito à validade informada.</span></section>
      </main>
    </div>
  );
}
