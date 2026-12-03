import { useEffect, useMemo, useState } from 'react';
import { ArrowLeft, FileDown, ImagePlus, Mail, MessageCircle, Plus, Trash2 } from 'lucide-react';
import { useNavigate } from 'react-router-dom';
import Header from '../../components/Header.jsx';
import { supabase } from '../../lib/supabase.js';
import { formatCurrency } from '../../utils/formatCurrency.js';
import { productMediaUrl } from '../../utils/productMediaUrl.js';
import '../../styles/customer-quote.css';

const defaultPrint = {
  filamentId: '', grams: '35', hours: '2', minutes: '30', waste: '10',
  power: '120', kwhPrice: '0.90', machineHour: '2.00',
  laborMinutes: '10', laborHour: '20', extraCost: '0',
  overhead: '10', paymentFee: '0', margin: '30'
};
const newItem = () => ({
  id: crypto.randomUUID(), source: 'catalog', productId: '', customName: '',
  dimensionCm: '', specification: '', quantity: 1, unitPrice: '', image: '',
  priceMode: 'suggested', ...defaultPrint
});
const QUOTE_DRAFT_DB = 'can-catalog-local';
const QUOTE_DRAFT_STORE = 'drafts';
const QUOTE_DRAFT_KEY = 'customer-quote-v1';

function openQuoteDraftDb() {
  return new Promise((resolve, reject) => {
    if (!('indexedDB' in window)) {
      reject(new Error('Este navegador não oferece suporte ao armazenamento local persistente.'));
      return;
    }
    const request = indexedDB.open(QUOTE_DRAFT_DB, 1);
    request.onupgradeneeded = () => {
      const db = request.result;
      if (!db.objectStoreNames.contains(QUOTE_DRAFT_STORE)) {
        db.createObjectStore(QUOTE_DRAFT_STORE);
      }
    };
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error || new Error('Falha ao abrir o armazenamento local.'));
  });
}

async function readQuoteDraft() {
  const db = await openQuoteDraftDb();
  const saved = await new Promise((resolve, reject) => {
    const transaction = db.transaction(QUOTE_DRAFT_STORE, 'readonly');
    const request = transaction.objectStore(QUOTE_DRAFT_STORE).get(QUOTE_DRAFT_KEY);
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error || new Error('Falha ao recuperar o rascunho.'));
    transaction.oncomplete = () => db.close();
    transaction.onerror = () => db.close();
  });
  if (saved && typeof saved === 'object') return saved;

  // Migra automaticamente o rascunho antigo da sessão para o armazenamento persistente.
  try {
    const legacy = sessionStorage.getItem('can-catalog:customer-quote:draft:v1');
    if (legacy) {
      const draft = JSON.parse(legacy);
      if (draft && typeof draft === 'object') {
        await writeQuoteDraft(draft);
        return draft;
      }
    }
  } catch (migrationError) {
    console.warn('Não foi possível migrar o rascunho antigo do orçamento.', migrationError);
  }
  return null;
}

async function writeQuoteDraft(draft) {
  const db = await openQuoteDraftDb();
  return new Promise((resolve, reject) => {
    const transaction = db.transaction(QUOTE_DRAFT_STORE, 'readwrite');
    transaction.objectStore(QUOTE_DRAFT_STORE).put(draft, QUOTE_DRAFT_KEY);
    transaction.oncomplete = () => {
      db.close();
      resolve();
    };
    transaction.onerror = () => {
      db.close();
      reject(transaction.error || new Error('Falha ao salvar o rascunho.'));
    };
    transaction.onabort = () => {
      db.close();
      reject(transaction.error || new Error('O navegador interrompeu o salvamento.'));
    };
  });
}
const money = (value) => formatCurrency(Number(value) || 0);
const number = value => Math.max(0, Number(value) || 0);
const getPrintDetails = product => Array.isArray(product?.product_print_details)
  ? product.product_print_details[0] || null
  : product?.product_print_details || null;
function calculatePrintPrice(item, filaments) {
  const filament = filaments.find(row => row.id === item.filamentId && row.active);
  if (!filament || number(filament.spool_weight_g) <= 0 || item.grams === '' || item.hours === '' || item.minutes === '') return null;
  const grams = number(item.grams);
  const printHours = number(item.hours) + Math.min(59, number(item.minutes)) / 60;
  const material = grams * (1 + number(item.waste) / 100)
    * (number(filament.spool_price) / number(filament.spool_weight_g));
  const electricity = printHours * (number(item.power) / 1000) * number(item.kwhPrice);
  const machine = printHours * number(item.machineHour);
  const labor = number(item.laborMinutes) / 60 * number(item.laborHour);
  const directCost = material + electricity + machine + labor + number(item.extraCost);
  const cost = directCost * (1 + number(item.overhead) / 100);
  const divisor = 1 - Math.min(80, number(item.margin)) / 100
    - Math.min(30, number(item.paymentFee)) / 100;
  if (divisor <= 0) return null;
  return { cost, suggested: cost / divisor, material, electricity, machine, labor };
}

export default function CustomerQuotePage() {
  const navigate = useNavigate();
  const [products, setProducts] = useState([]);
  const [filaments, setFilaments] = useState([]);
  const [customer, setCustomer] = useState('');
  const [customerEmail, setCustomerEmail] = useState('');
  const [customerWhatsapp, setCustomerWhatsapp] = useState('');
  const [validUntil, setValidUntil] = useState('');
  const [notes, setNotes] = useState('');
  const [items, setItems] = useState([newItem()]);
  const [discountType, setDiscountType] = useState('percent');
  const [discountValue, setDiscountValue] = useState('');
  const [draftReady, setDraftReady] = useState(false);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [generatingPdf, setGeneratingPdf] = useState(false);

  useEffect(() => {
    let active = true;
    async function loadProducts() {
      try {
        const [filamentResult, productResult] = await Promise.all([
          supabase.from('filament_types').select('id, name, material, color, spool_weight_g, spool_price, active').eq('active', true).order('name'),
          supabase.from('products').select('id, name, product_images(*), product_print_details(filament_weight_g, print_time_hours, print_time_minutes)').eq('published', true).order('name')
        ]);
        if (!active) return;
        if (filamentResult.error) {
          setError('Não foi possível carregar os filamentos. Confira as permissões do banco; o orçamento poderá ser preenchido manualmente.');
        } else {
          const filamentData = filamentResult.data || [];
          setFilaments(filamentData);
          setItems(current => current.map(item => item.filamentId || !filamentData.length
            ? item : { ...item, filamentId: filamentData[0].id }));
        }
        if (productResult.error) throw productResult.error;
        setProducts((productResult.data || []).map(product => {
          const images = [...(product.product_images || [])].sort((a, b) => (a.sort_order || 0) - (b.sort_order || 0));
          const image = images.find(media => media.cloudinary_url && media.cloudinary_resource_type !== 'video') || images.find(media => media.media_type !== 'video');
          return { ...product, image: productMediaUrl(image, 500) || '' };
        }));
      } catch (loadError) {
        if (active) setError(`Falha ao carregar produtos do catálogo: ${loadError?.message || 'verifique a conexão e as permissões.'} Você ainda pode adicionar um item personalizado.`);
      } finally {
        if (active) setLoading(false);
      }
    }
    void loadProducts();
    return () => { active = false; };
  }, []);

  useEffect(() => {
    let active = true;
    readQuoteDraft()
      .then(draft => {
        if (!active) return;
        if (draft) {
          setCustomer(draft.customer ?? '');
          setCustomerEmail(draft.customerEmail ?? '');
          setCustomerWhatsapp(draft.customerWhatsapp ?? '');
          setValidUntil(draft.validUntil ?? '');
          setNotes(draft.notes ?? '');
          setItems(Array.isArray(draft.items) && draft.items.length ? draft.items : [newItem()]);
          setDiscountType(draft.discountType === 'fixed' ? 'fixed' : 'percent');
          setDiscountValue(draft.discountValue ?? '');
        }
      })
      .catch(storageError => {
        console.error('Não foi possível recuperar o rascunho salvo do orçamento.', storageError);
        if (active) setError('Não foi possível recuperar o rascunho salvo neste navegador.');
      })
      .finally(() => {
        if (active) setDraftReady(true);
      });
    return () => { active = false; };
  }, []);

  useEffect(() => {
    if (!draftReady) return;
    const draft = { customer, customerEmail, customerWhatsapp, validUntil, notes, items, discountType, discountValue, savedAt: new Date().toISOString() };
    writeQuoteDraft(draft).catch(storageError => {
      console.error('Não foi possível salvar o rascunho do orçamento.', storageError);
      setError('O navegador não conseguiu salvar o rascunho. Verifique o espaço disponível nas configurações do site.');
    });
  }, [draftReady, customer, customerEmail, customerWhatsapp, validUntil, notes, items, discountType, discountValue]);

  const suggestions = useMemo(() => items.map(item => ({
    id: item.id, result: calculatePrintPrice(item, filaments)
  })), [items, filaments]);
  useEffect(() => {
    setItems(current => {
      let changed = false;
      const next = current.map(item => {
        const suggestion = suggestions.find(row => row.id === item.id)?.result?.suggested;
        if (item.priceMode !== 'manual' && suggestion > 0
          && Math.abs((Number(item.unitPrice) || 0) - suggestion) > 0.005) {
          changed = true;
          return { ...item, unitPrice: suggestion.toFixed(2) };
        }
        return item;
      });
      return changed ? next : current;
    });
  }, [suggestions]);
  const subtotal = useMemo(() => items.reduce((sum, item) => sum + (Number(item.unitPrice) || 0) * (Number(item.quantity) || 0), 0), [items]);
  const rawDiscount = Number(discountValue) || 0;
  const discount = Math.min(subtotal, Math.max(0, discountType === 'percent' ? subtotal * Math.min(100, rawDiscount) / 100 : rawDiscount));
  const total = Math.max(0, subtotal - discount);
  const issueDate = new Intl.DateTimeFormat('pt-BR').format(new Date());
  const formattedValidity = validUntil ? new Intl.DateTimeFormat('pt-BR', { timeZone: 'UTC' }).format(new Date(`${validUntil}T00:00:00Z`)) : 'Não informada';

  function updateItem(id, key, value) {
    setItems(current => current.map(item => item.id === id ? {
      ...item, [key]: value,
      ...(key === 'unitPrice' ? { priceMode: 'manual' } : {})
    } : item));
  }
  function setSource(itemId, source) {
    setItems(current => current.map(item => item.id === itemId ? {
      ...newItem(), id: item.id, source, filamentId: item.filamentId || filaments[0]?.id || ''
    } : item));
  }
  function applyProduct(itemId, productId) {
    const product = products.find(row => row.id === productId);
    const details = getPrintDetails(product);
    setItems(current => current.map(item => item.id === itemId ? {
      ...item, productId, priceMode: 'suggested',
      grams: details?.filament_weight_g != null ? String(details.filament_weight_g) : '',
      hours: details?.print_time_hours != null ? String(details.print_time_hours) : '',
      minutes: details?.print_time_minutes != null ? String(details.print_time_minutes) : ''
    } : item));
  }
  function useSuggestedPrice(itemId) {
    setItems(current => current.map(item => item.id === itemId ? { ...item, priceMode: 'suggested' } : item));
  }
  async function generateQuotePdf() {
    const [{ pdf }, { default: CustomerQuotePDF }] = await Promise.all([
      import('@react-pdf/renderer'),
      import('./pdf/CustomerQuotePDF.jsx')
    ]);
    const pdfItems = items.map(item => {
      const product = products.find(row => row.id === item.productId);
      let productImage = product?.image || '';
      if (productImage.includes('/upload/')) {
        productImage = productImage.replace('/upload/f_auto,', '/upload/f_jpg,');
      }
      return {
        ...item,
        productName: product?.name || '',
        productImage: item.source === 'catalog' ? productImage : ''
      };
    });
    const discountLabel = 'Desconto à vista (' + (discountType === 'percent' ? rawDiscount + '%' : 'valor fixo') + ')';
    const document = (
      <CustomerQuotePDF
        customer={customer}
        validity={formattedValidity}
        issueDate={issueDate}
        items={pdfItems}
        notes={notes}
        subtotal={subtotal}
        discount={discount}
        discountLabel={discountLabel}
        total={total}
        money={money}
      />
    );
    const blob = await pdf(document).toBlob();
    const safeCustomer = (customer || 'cliente').normalize('NFD').replace(/[\\u0300-\\u036f]/g, '').replace(/[^a-zA-Z0-9-]+/g, '-').replace(/^-|-$/g, '').toLowerCase();
    return {
      blob,
      fileName: 'CAN-GROUP-orcamento-' + (safeCustomer || 'cliente') + '.pdf'
    };
  }

  function downloadQuotePdf(blob, fileName) {
    const url = URL.createObjectURL(blob);
    const link = window.document.createElement('a');
    link.href = url;
    link.download = fileName;
    window.document.body.appendChild(link);
    link.click();
    link.remove();
    window.setTimeout(() => URL.revokeObjectURL(url), 1000);
  }

  async function handlePrint() {
    if (generatingPdf) return false;
    setGeneratingPdf(true);
    setError('');
    try {
      const { blob, fileName } = await generateQuotePdf();
      downloadQuotePdf(blob, fileName);
      return true;
    } catch (pdfError) {
      console.error('Falha ao gerar PDF do orçamento.', pdfError);
      setError('Não foi possível gerar o PDF. Verifique as imagens dos produtos e tente novamente.');
      return false;
    } finally {
      setGeneratingPdf(false);
    }
  }

  function getQuoteMessage() {
    return `Olá${customer ? `, ${customer}` : ''}, tudo bem?\\n\\nEncaminho em anexo o orçamento preparado especialmente para você, com os detalhes dos produtos, valores e condições da proposta.\\n\\nAgradecemos pela oportunidade e ficamos à disposição para esclarecer qualquer dúvida ou realizar os ajustes necessários.\\n\\nSerá um prazer atender você!\\n\\nCAN GROUP`;
  }

  async function shareQuote(channel) {
    if (generatingPdf) return;
    const email = customerEmail.trim();
    const phone = customerWhatsapp.replace(/\\D/g, '');
    if (channel === 'email' && !email) {
      setError('Informe o e-mail do cliente antes de preparar a mensagem.');
      return;
    }
    if (channel === 'whatsapp' && !phone) {
      setError('Informe o WhatsApp do cliente com DDD antes de preparar a mensagem.');
      return;
    }

    setGeneratingPdf(true);
    setError('');
    try {
      const { blob, fileName } = await generateQuotePdf();
      const file = new File([blob], fileName, { type: 'application/pdf' });
      const shareData = {
        title: `Orçamento CAN GROUP${customer ? ` - ${customer}` : ''}`,
        text: getQuoteMessage(),
        files: [file]
      };

      if (navigator.share && navigator.canShare?.({ files: [file] })) {
        try {
          await navigator.share(shareData);
          return;
        } catch (shareError) {
          if (shareError?.name === 'AbortError') return;
          console.warn('Compartilhamento nativo indisponível neste momento; usando envio por link.', shareError);
        }
      }

      downloadQuotePdf(blob, fileName);
      const fallbackMessage = `${getQuoteMessage()}\\n\\nO PDF do orçamento foi baixado no seu dispositivo. Por favor, anexe o arquivo baixado antes de enviar.`;
      if (channel === 'email') {
        const subject = `Orçamento CAN GROUP${customer ? ` - ${customer}` : ''}`;
        window.location.href = `mailto:${encodeURIComponent(email)}?subject=${encodeURIComponent(subject)}&body=${encodeURIComponent(fallbackMessage)}`;
      } else {
        window.location.href = `https://wa.me/${phone}?text=${encodeURIComponent(fallbackMessage)}`;
      }
    } catch (pdfError) {
      console.error('Falha ao gerar ou compartilhar PDF do orçamento.', pdfError);
      setError('Não foi possível preparar o PDF para envio. Verifique as imagens dos produtos e tente novamente.');
    } finally {
      setGeneratingPdf(false);
    }
  }

  function handleSendEmail() {
    return shareQuote('email');
  }

  function handleSendWhatsapp() {
    return shareQuote('whatsapp');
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
          <button className="button button-dark" type="button" onClick={handlePrint} disabled={generatingPdf}><FileDown size={16} /> {generatingPdf ? "Gerando PDF…" : "Baixar PDF"}</button>
        </div>
        <header className="quote-print-brand">
          <div className="quote-brand-mark" aria-hidden="true"><span>Ｃ</span><span>Ａ</span><span>Ｎ</span></div>
          <div className="quote-brand-name"><strong>CAN GROUP</strong><small>IMPRESSÃO 3D · PERSONALIZADOS</small></div>
          <div className="quote-brand-meta"><strong>PROPOSTA COMERCIAL</strong><span>Emitida em {issueDate}</span></div>
        </header>
        <header className="quote-heading">
          <span className="eyebrow">CAN GROUP · PROPOSTA COMERCIAL</span>
          <h1>Orçamento de produtos</h1>
          <p>Monte uma proposta personalizada com medidas, especificações e valores.</p>
        </header>

        <section className="quote-print-customer">
          <div><span>CLIENTE</span><strong>{customer || 'Cliente não informado'}</strong></div>
          <div><span>VALIDADE DA PROPOSTA</span><strong>{formattedValidity}</strong></div>
        </section>

        <section className="quote-panel quote-customer">
          <h2>Dados do cliente</h2>
          <div className="quote-form-grid">
            <label>Nome do cliente<input value={customer} onChange={e => setCustomer(e.target.value)} placeholder="Nome ou empresa" /></label>
            <label>Validade da proposta<input type="date" value={validUntil} onChange={e => setValidUntil(e.target.value)} /></label>
            <label>E-mail do cliente<input type="email" value={customerEmail} onChange={e => setCustomerEmail(e.target.value)} placeholder="cliente@exemplo.com" /></label>
            <label>WhatsApp do cliente<input type="tel" value={customerWhatsapp} onChange={e => setCustomerWhatsapp(e.target.value)} placeholder="DDD + número (ex.: 5513999999999)" /></label>
          </div>
        </section>

        <section className="quote-panel">
          <div className="quote-section-title"><h2>Produtos e medidas</h2></div>
          {loading && <p>Carregando produtos do catálogo…</p>}
          {!loading && !products.length && <p className="quote-muted">Nenhum produto do catálogo foi carregado. Você pode incluir itens personalizados abaixo.</p>}
          {items.map((item, index) => {
            const product = products.find(p => p.id === item.productId);
            const image = item.source === 'custom' ? item.image : product?.image;
            const itemName = item.source === 'custom' ? (item.customName || 'Item personalizado') : (product?.name || 'Produto do catálogo');
            const itemSubtotal = (Number(item.unitPrice) || 0) * (Number(item.quantity) || 0);
            return <article className="quote-item" key={item.id}>
              <div className="quote-print-row">
                <span className="quote-print-index">{String(index + 1).padStart(2, '0')}</span>
                {image ? <img className="quote-print-item-image" src={image} alt={itemName} /> : <div className="quote-print-item-image quote-print-no-image">CAN</div>}
                <div className="quote-print-item-description"><strong>{itemName}</strong><div><span className={`quote-print-tag ${item.source === 'custom' ? 'is-custom' : ''}`}>{item.source === 'custom' ? 'PERSONALIZADO' : 'CATÁLOGO'}</span><span>{item.specification || (item.dimensionCm ? `Altura ${item.dimensionCm} cm` : 'Produto personalizado')}</span></div></div>
                <span className="quote-print-measure">{item.dimensionCm ? `${item.dimensionCm} cm` : '—'}</span>
                <span className="quote-print-quantity">{item.quantity || 0}</span>
                <span className="quote-print-unit">{money(item.unitPrice)}</span>
                <strong className="quote-print-subtotal">{money(itemSubtotal)}</strong>
              </div>
              {image ? <img className="quote-item-image" src={image} alt={item.source === 'custom' ? item.customName || 'Imagem do item personalizado' : product?.name || 'Imagem do produto'} /> : <div className="quote-item-image quote-image-placeholder"><ImagePlus size={22} /><span>CAN</span></div>}
              <div className="quote-item-fields">
                <label className="quote-source-field">Tipo de item<select value={item.source} onChange={e => setSource(item.id, e.target.value)}><option value="catalog">Produto do catálogo</option><option value="custom">Item personalizado (fora do catálogo)</option></select></label>
                {item.source === 'catalog' ? <label className="quote-product-field">Produto<select value={item.productId} onChange={e => applyProduct(item.id, e.target.value)}><option value="">Selecione do catálogo</option>{products.map(p => <option value={p.id} key={p.id}>{p.name}</option>)}</select></label> : <label className="quote-product-field">Nome do item personalizado<input value={item.customName} onChange={e => updateItem(item.id, 'customName', e.target.value)} placeholder="Ex.: peça sob medida" /></label>}
                <label>Medida (cm)<input type="number" min="0.1" step="0.1" value={item.dimensionCm} onChange={e => updateItem(item.id, 'dimensionCm', e.target.value)} placeholder="Ex.: 10" /></label>
                <label>Quantidade<input type="number" min="1" step="1" value={item.quantity} onChange={e => updateItem(item.id, 'quantity', e.target.value)} /></label>
                <label>Preço unitário (R$)<input type="number" min="0" step="0.01" value={item.unitPrice} onChange={e => updateItem(item.id, 'unitPrice', e.target.value)} placeholder="0,00" />
                  {item.priceMode === 'manual' && <small>Preço editado manualmente · <button type="button" className="quote-inline-action" onClick={() => useSuggestedPrice(item.id)}>Usar preço calculado</button></small>}
                </label>
                <label className="quote-spec-field">Especificações<input value={item.specification} onChange={e => updateItem(item.id, 'specification', e.target.value)} placeholder="Ex.: altura, largura, cor, material, acabamento..." /></label>
                {item.source === 'custom' && <label className="quote-image-upload"><span>Imagem do item (até 5 MB)</span><input type="file" accept="image/*" onChange={e => handleImage(item.id, e.target.files?.[0])} /></label>}
                <div className="quote-line-total"><span>Subtotal</span><strong>{money((Number(item.unitPrice) || 0) * (Number(item.quantity) || 0))}</strong></div>
                <div className="quote-print-calculator">
                  <div className="quote-print-heading"><strong>Cálculo de custo 3D</strong><span>{item.priceMode === 'manual' ? 'Preço manual' : 'Preço automático'}</span></div>
                  <label>Filamento<select value={item.filamentId} onChange={e => updateItem(item.id, 'filamentId', e.target.value)}><option value="">Selecione o filamento</option>{filaments.map(row => <option key={row.id} value={row.id}>{row.name} · {row.material}{row.color ? ' · ' + row.color : ''}</option>)}</select></label>
                  <div className="quote-print-grid">
                    <label>Consumo (g)<input type="number" min="0" step="0.01" value={item.grams} onChange={e => updateItem(item.id, 'grams', e.target.value)} /></label>
                    <label>Horas<input type="number" min="0" step="1" value={item.hours} onChange={e => updateItem(item.id, 'hours', e.target.value)} /></label>
                    <label>Minutos<input type="number" min="0" max="59" step="1" value={item.minutes} onChange={e => updateItem(item.id, 'minutes', e.target.value)} /></label>
                    <label>Desperdício (%)<input type="number" min="0" step="1" value={item.waste} onChange={e => updateItem(item.id, 'waste', e.target.value)} /></label>
                    <label>Potência (W)<input type="number" min="0" step="1" value={item.power} onChange={e => updateItem(item.id, 'power', e.target.value)} /></label>
                    <label>Energia (R$/kWh)<input type="number" min="0" step="0.01" value={item.kwhPrice} onChange={e => updateItem(item.id, 'kwhPrice', e.target.value)} /></label>
                    <label>Máquina (R$/h)<input type="number" min="0" step="0.01" value={item.machineHour} onChange={e => updateItem(item.id, 'machineHour', e.target.value)} /></label>
                    <label>Mão de obra (min)<input type="number" min="0" step="1" value={item.laborMinutes} onChange={e => updateItem(item.id, 'laborMinutes', e.target.value)} /></label>
                    <label>Mão de obra (R$/h)<input type="number" min="0" step="0.01" value={item.laborHour} onChange={e => updateItem(item.id, 'laborHour', e.target.value)} /></label>
                    <label>Extras (R$)<input type="number" min="0" step="0.01" value={item.extraCost} onChange={e => updateItem(item.id, 'extraCost', e.target.value)} /></label>
                    <label>Custos indiretos (%)<input type="number" min="0" step="1" value={item.overhead} onChange={e => updateItem(item.id, 'overhead', e.target.value)} /></label>
                    <label>Taxa pagamento (%)<input type="number" min="0" max="30" step="0.1" value={item.paymentFee} onChange={e => updateItem(item.id, 'paymentFee', e.target.value)} /></label>
                    <label>Margem de lucro (%)<input type="number" min="0" max="80" step="1" value={item.margin} onChange={e => updateItem(item.id, 'margin', e.target.value)} /></label>
                  </div>
                  {(() => {
                    const result = suggestions.find(row => row.id === item.id)?.result;
                    return result ? <div className="quote-calculated-cost"><span>Custo estimado por unidade</span><strong>{money(result.cost)}</strong><span>Preço recomendado por unidade</span><strong>{money(result.suggested)}</strong></div>
                      : <p className="quote-muted">{!item.filamentId ? 'Selecione um filamento ativo para calcular o preço recomendado.' : item.grams === '' || item.hours === '' || item.minutes === '' ? 'Informe gramas e tempo do fatiador para esta variação. O sistema não estima esses valores pela medida em centímetros.' : 'Revise a margem e a taxa de pagamento para obter um preço recomendado válido.'} Os valores podem ser ajustados para cada medida.</p>;
                  })()}
                </div>
              </div>
              {items.length > 1 && <button className="quote-remove" type="button" aria-label={`Remover item ${index + 1}`} onClick={() => setItems(current => current.filter(row => row.id !== item.id))}><Trash2 size={17} /></button>}
            </article>;
          })}
          <div className="quote-add-item-row"><button className="button button-outline" type="button" onClick={() => setItems(current => [...current, { ...newItem(), filamentId: filaments[0]?.id || '' }])}><Plus size={16} /> Adicionar item</button></div>
          {error && <p className="quote-error" role="alert">{error}</p>}
        </section>

        <section className="quote-panel quote-send-panel">
          <h2>Enviar orçamento</h2>
          <p>Em navegadores compatíveis, o PDF será anexado ao compartilhamento nativo. Se não houver suporte, o arquivo será baixado e a mensagem abrirá pronta para você anexá-lo.</p>
          <div className="quote-send-actions">
            <button className="button button-dark" type="button" onClick={handleSendWhatsapp} disabled={generatingPdf}><MessageCircle size={16} /> Enviar pelo WhatsApp</button>
            <button className="button button-outline" type="button" onClick={handleSendEmail} disabled={generatingPdf}><Mail size={16} /> Enviar por e-mail</button>
          </div>
        </section>

        <section className="quote-print-summary">
          <div className="quote-print-notes"><span>OBSERVAÇÕES</span><p>{notes || 'Prazo de produção, entrega e demais condições a combinar.'}</p></div>
          <div className="quote-print-financials"><div><span>Subtotal</span><strong>{money(subtotal)}</strong></div>{discount > 0 && <div><span>Desconto à vista ({discountType === 'percent' ? `${rawDiscount}%` : 'valor fixo'})</span><strong>− {money(discount)}</strong></div>}<div className="quote-print-grand-total"><span><strong>TOTAL À VISTA</strong><small>Pagamento com desconto aplicado</small></span><strong>{money(total)}</strong></div></div>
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
