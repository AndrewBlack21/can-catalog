import { useEffect, useState } from 'react';
import { DndContext, PointerSensor, TouchSensor, KeyboardSensor, closestCenter, useSensor, useSensors } from '@dnd-kit/core';
import { SortableContext, useSortable, verticalListSortingStrategy, sortableKeyboardCoordinates } from '@dnd-kit/sortable';
import { CSS } from '@dnd-kit/utilities';
import { useNavigate } from 'react-router-dom';
import { ArrowDown, ArrowUp, Calculator, ChartNoAxesCombined, ImagePlus, LogOut, Megaphone, Package, PackagePlus, Palette, Pencil, RefreshCw, Save, Search, ShieldCheck, Star, Trash2, Wallet, X } from 'lucide-react';
import { supabase } from '../../lib/supabase.js';
import { formatCurrency } from '../../utils/formatCurrency.js';
import { productMediaUrl } from '../../utils/productMediaUrl.js';
import '../../styles/infinitepay.css';
import '../../styles/admin-sidebar.css';
import '../../styles/product-options.css';
import SeasonalSettings from './SeasonalSettings.jsx';
import ProductOptionsAdmin from './ProductOptionsAdmin.jsx';

const blankProduct = {
  name: '', slug: '', category_id: '', description: '', price_mode: 'fixed', price: '',
  availability: 'available', stock_quantity: '', customization_enabled: false,
  featured: false, published: false, available_colors: '', makerworld_url: '', filament_weight_g: '', print_time_hours: '', print_time_minutes: ''
};
const slugify = (value) => value.toLocaleLowerCase('pt-BR').normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '');
function SortableFeaturedRow({ product, children }) {
  const { attributes, listeners, setNodeRef, transform, transition, isDragging } = useSortable({ id: product.id });
  return <article ref={setNodeRef}
    className={"admin-product-row featured-draggable-row" + (isDragging ? " is-sorting" : "")}
    style={{ transform: CSS.Transform.toString(transform), transition, position: 'relative', zIndex: isDragging ? 5 : 'auto', opacity: isDragging ? 0.65 : 1 }}>
    <button type="button" className="featured-drag-grip" {...attributes} {...listeners}
      title="Arraste para reordenar" aria-label={"Reordenar " + product.name}>⠿</button>
    {children}
  </article>;
}

const getProductPrintDetails = (product) => {
  const details = product?.product_print_details;
  return Array.isArray(details) ? details[0] || null : details || null;
};

export default function DashboardPage() {
  const [products, setProducts] = useState([]);
  const [categories, setCategories] = useState([]);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  const [busy, setBusy] = useState(false);
  const [editingId, setEditingId] = useState(null);
  const [form, setForm] = useState(blankProduct);
  const [files, setFiles] = useState([]);
  const [existingMedia, setExistingMedia] = useState([]);
  const sensors = useSensors(useSensor(PointerSensor, { activationConstraint: { distance: 6 } }), useSensor(TouchSensor, { activationConstraint: { delay: 150, tolerance: 5 } }), useSensor(KeyboardSensor, { coordinateGetter: sortableKeyboardCoordinates }));
  const [categoryName, setCategoryName] = useState('');
  const [publicationTab, setPublicationTab] = useState('all');
  const [productSearch, setProductSearch] = useState('');
  const [categoryFilter, setCategoryFilter] = useState('all');
  const [publicationFilter, setPublicationFilter] = useState('all');
  const [selectedProducts, setSelectedProducts] = useState([]);
  const [bulkCategory, setBulkCategory] = useState("");
  const [activeAdminSection, setActiveAdminSection] = useState('products');
  const navigate = useNavigate();

  async function loadData() {
    const [p, c] = await Promise.all([
      supabase.from('products').select('*, categories(name), product_images(*), product_print_details(*), product_options(id,active)').order('created_at', { ascending: false }),
      supabase.from('categories').select('*').order('sort_order')
    ]);
    if (p.error) setError(`Falha ao carregar produtos: ${p.error.message}`);
    else setProducts(p.data || []);
    if (!c.error) setCategories(c.data || []);
  }

  useEffect(() => { void loadData(); }, []);

  async function logout() { await supabase.auth.signOut(); navigate('/adm'); }
  function resetForm() { setEditingId(null); setForm(blankProduct); setFiles([]); setExistingMedia([]); setError(''); setNotice(''); }
  function editProduct(product) {
    const printDetails = getProductPrintDetails(product);
    setEditingId(product.id);
    setForm({
      name: product.name || '', slug: product.slug || '', category_id: product.category_id || '',
      description: product.description || '', price_mode: product.price_mode || 'fixed',
      price: product.price ?? '', availability: product.availability || 'available',
      stock_quantity: product.stock_quantity ?? '', customization_enabled: !!product.customization_enabled,
      featured: !!product.featured, published: !!product.published,
      available_colors: Array.isArray(product.available_colors) ? product.available_colors.join(', ') : '',
      makerworld_url: printDetails?.makerworld_url || '',
      filament_weight_g: printDetails?.filament_weight_g ?? '',
      print_time_hours: printDetails?.print_time_hours ?? '',
      print_time_minutes: printDetails?.print_time_minutes ?? ''
    });
    setFiles([]);
    setExistingMedia([...(product.product_images || [])].sort((a,b) => (a.sort_order || 0) - (b.sort_order || 0)));
    setError('');
    setNotice('');
    window.scrollTo({ top: 0, behavior: 'smooth' });
  }
  async function cloudinaryRequest(action, payload = {}) {
    const { data: { session: currentSession } } = await supabase.auth.getSession();
    if (!currentSession?.access_token) throw new Error('Sua sessão expirou. Entre novamente.');
    const response = await fetch('/api/cloudinary-media', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${currentSession.access_token}`
      },
      body: JSON.stringify({ action, ...payload })
    });
    const data = await response.json().catch(() => ({}));
    if (!response.ok) throw new Error(data.error || 'Falha na operação com o Cloudinary.');
    return data;
  }

  async function removeProductMedia(media) {
    const label = media.media_type === 'video' ? 'vídeo' : 'imagem';
    if (!window.confirm(`Deseja realmente remover esta ${label} do produto?`)) return;
    setBusy(true); setError(''); setNotice('');
    try {
      if (media.cloudinary_public_id) {
        await cloudinaryRequest('delete', { mediaId: media.id });
      }
      const { error: deleteRowError } = await supabase
        .from('product_images')
        .delete()
        .eq('id', media.id);
      if (deleteRowError) throw new Error(deleteRowError.message);
      setExistingMedia(items => items.filter(item => item.id !== media.id));
      await loadData();
      setNotice(`${label === 'vídeo' ? 'Vídeo' : 'Imagem'} removida com sucesso.`);
    } catch (removeError) {
      setError(`Não foi possível remover a mídia: ${removeError.message}`);
    } finally {
      setBusy(false);
    }
  }
  async function saveProduct(event) {
    event.preventDefault(); setBusy(true); setError(''); setNotice('');
    const slug = slugify(form.slug || form.name);
    if (!slug) { setError('Informe um nome válido para o produto.'); setBusy(false); return; }
    const payload = {
      name: form.name.trim(), slug, category_id: form.category_id || null,
      description: form.description.trim(), price_mode: form.price_mode,
      price: form.price_mode === 'quote' ? null : Number(form.price),
      availability: form.availability,
      stock_quantity: form.stock_quantity === '' ? null : Number(form.stock_quantity),
      customization_enabled: form.customization_enabled, featured: form.featured, published: form.published,
      available_colors: form.available_colors.split(',').map(color => color.trim()).filter(Boolean)
    };
    const makerworldUrl = form.makerworld_url.trim();
    if (makerworldUrl && !makerworldUrl.startsWith('https://') && !makerworldUrl.startsWith('http://')) {
      setError('O link do MakerWorld deve começar com https:// ou http://.'); setBusy(false); return;
    }
    const filamentWeight = form.filament_weight_g === '' ? null : Number(form.filament_weight_g);
    if (filamentWeight !== null && (!Number.isFinite(filamentWeight) || filamentWeight < 0)) {
      setError('Informe uma quantidade de gramas válida.'); setBusy(false); return;
    }
    const printHours = form.print_time_hours === '' ? null : Number(form.print_time_hours);
    const printMinutes = form.print_time_minutes === '' ? null : Number(form.print_time_minutes);
    if ((printHours !== null && (!Number.isInteger(printHours) || printHours < 0)) || (printMinutes !== null && (!Number.isInteger(printMinutes) || printMinutes < 0 || printMinutes > 59))) {
      setError('Informe o tempo em horas inteiras e minutos entre 0 e 59.'); setBusy(false); return;
    }
    const hasPrintTime = printHours !== null || printMinutes !== null;
    if (payload.price_mode === 'fixed' && (!Number.isFinite(payload.price) || payload.price < 0)) {
      setError('Informe um preço válido ou selecione “Sob consulta”.'); setBusy(false); return;
    }
    const invalidFile = files.find(file => {
      const extension = file.name.split('.').pop()?.toLowerCase();
      const isImage = ['image/jpeg', 'image/png', 'image/webp', 'image/avif'].includes(file.type) || ['jpg','jpeg','png','webp','avif'].includes(extension);
      const isVideo = ['video/mp4', 'video/webm'].includes(file.type) || ['mp4','webm'].includes(extension);
      return (!isImage && !isVideo) || file.size > (isVideo ? 200 : 5) * 1024 * 1024;
    });
    if (invalidFile) {
      setError('Arquivo inválido. Use imagens de até 5 MB ou vídeos MP4/WebM de até 200 MB.');
      setBusy(false); return;
    }
    const result = editingId
      ? await supabase.from('products').update(payload).eq('id', editingId).select('id').single()
      : await supabase.from('products').insert(payload).select('id').single();
    if (result.error || !result.data) {
      setError(result.error?.code === '23505' ? 'Já existe um produto com esse endereço (slug). Altere o slug.' : 'Não foi possível salvar. Verifique os campos e as permissões do administrador.');
      setBusy(false); return;
    }
    const productId = result.data.id;
    const printDetails = await supabase.from('product_print_details').upsert({
      product_id: productId,
      makerworld_url: makerworldUrl,
      filament_weight_g: filamentWeight,
      print_time_hours: hasPrintTime ? (printHours ?? 0) : null,
      print_time_minutes: hasPrintTime ? (printMinutes ?? 0) : null,
      updated_at: new Date().toISOString()
    }, { onConflict: 'product_id' });
    if (printDetails.error) {
      setError(`Produto salvo, mas os dados internos de impressão falharam: ${printDetails.error.message}`);
      setBusy(false); await loadData(); return;
    }
    const { data: lastMedia } = await supabase
      .from('product_images')
      .select('sort_order')
      .eq('product_id', productId)
      .order('sort_order', { ascending: false })
      .limit(1)
      .maybeSingle();
    let nextSortOrder = Number.isInteger(lastMedia?.sort_order) ? lastMedia.sort_order + 1 : 0;

    for (const file of files) {
      const extension = file.name.split('.').pop()?.toLowerCase();
      const mediaType = file.type.startsWith('video/') || ['mp4','webm'].includes(extension) ? 'video' : 'image';
      try {
        const signed = await cloudinaryRequest('sign-upload', {
          productId, fileSize: file.size, fileType: file.type || extension
        });
        const uploadBody = new FormData();
        uploadBody.append('file', file);
        uploadBody.append('api_key', signed.apiKey);
        uploadBody.append('timestamp', String(signed.timestamp));
        uploadBody.append('folder', signed.folder);
        uploadBody.append('upload_preset', signed.uploadPreset);
        uploadBody.append('signature', signed.signature);

        const uploadResponse = await fetch(`https://api.cloudinary.com/v1_1/${signed.cloudName}/auto/upload`, {
          method: 'POST',
          body: uploadBody
        });
        const uploaded = await uploadResponse.json().catch(() => ({}));
        if (!uploadResponse.ok || !uploaded.secure_url || !uploaded.public_id) {
          throw new Error(uploaded.error?.message || `Falha ao enviar ${file.name} para o Cloudinary.`);
        }

        const verified = await cloudinaryRequest('verify-upload', {
          productId,
          publicId: uploaded.public_id,
          resourceType: uploaded.resource_type || mediaType,
          fileSize: file.size,
          fileType: file.type || extension
        });

        const imageRow = await supabase.from('product_images').insert({
          product_id: productId,
          storage_path: null,
          cloudinary_public_id: uploaded.public_id,
          cloudinary_url: verified.secureUrl,
          cloudinary_resource_type: verified.resourceType,
          alt_text: payload.name,
          media_type: mediaType,
          sort_order: nextSortOrder
        });
        if (imageRow.error) {
          await cloudinaryRequest('delete-orphan', {
            productId, publicId: uploaded.public_id,
            resourceType: uploaded.resource_type || mediaType
          }).catch(() => {});
          throw new Error(`Arquivo enviado, mas não foi possível registrar no banco: ${imageRow.error.message}`);
        }
        nextSortOrder += 1;
      } catch (uploadError) {
        setError(`Produto salvo, mas o envio de ${file.name} falhou: ${uploadError.message}`);
        setBusy(false);
        await loadData();
        return;
      }
    }
    await loadData();
    setBusy(false);
    resetForm();
    setNotice(editingId ? 'Produto atualizado com sucesso.' : 'Produto cadastrado com sucesso.');
  }
  async function setFeatured(product, featured) {
    setBusy(true); setError(""); setNotice("");
    let featuredOrder = null;
    if (featured) {
      const current = products.filter(item => item.featured);
      featuredOrder = current.reduce((max,item) => Math.max(max,Number(item.featured_order)||0),0)+1;
    }
    const { error: err } = await supabase.from("products").update({ featured, featured_order: featuredOrder }).eq("id", product.id);
    if (err) setError("Não foi possível atualizar o destaque.");
    else { await loadData(); setNotice(featured ? "Produto adicionado ao final dos destaques." : "Produto removido dos destaques."); }
    setBusy(false);
  }
  async function moveFeatured(product, direction) {
    const ordered = products.filter(item => item.featured).sort((a,b) => (Number(a.featured_order)||999999)-(Number(b.featured_order)||999999));
    const index = ordered.findIndex(item => item.id === product.id);
    const target = index + direction;
    if (index < 0 || target < 0 || target >= ordered.length) return;
    setBusy(true); setError(""); setNotice("");
    const first = ordered[index], second = ordered[target];
    const firstOrder = Number(first.featured_order)||index+1;
    const secondOrder = Number(second.featured_order)||target+1;
    const a = await supabase.from("products").update({featured_order:secondOrder}).eq("id",first.id);
    const b = await supabase.from("products").update({featured_order:firstOrder}).eq("id",second.id);
    if(a.error||b.error) setError("Não foi possível alterar a ordem dos destaques.");
    else { await loadData(); setNotice("Ordem dos destaques atualizada."); }
    setBusy(false);
  }
  async function reorderFeatured(draggedId, targetId) {
    if (!draggedId || !targetId || draggedId === targetId) return;
    const ordered = products.filter(item => item.featured).sort((a,b) => (Number(a.featured_order)||999999)-(Number(b.featured_order)||999999));
    const from = ordered.findIndex(item => item.id === draggedId);
    const to = ordered.findIndex(item => item.id === targetId);
    if (from < 0 || to < 0 || from === to) return;
    const next = [...ordered];
    const [moved] = next.splice(from,1);
    next.splice(to,0,moved);
    setBusy(true); setError(''); setNotice('');
    for (let index=0; index<next.length; index++) {
      const {error: updateError} = await supabase.from('products').update({featured_order:index+1}).eq('id',next[index].id);
      if (updateError) {
        setError('Não foi possível salvar a nova ordem dos destaques: '+updateError.message);
        setBusy(false);
        await loadData();
        return;
      }
    }
    await loadData();
    setNotice('Ordem dos destaques atualizada.');
    setBusy(false);
  }
  async function setPublished(product, published) {
    setBusy(true); setError(''); setNotice('');
    const { error: err } = await supabase.from('products').update({ published }).eq('id', product.id);
    if (err) setError('Não foi possível atualizar a publicação.');
    else { await loadData(); setNotice(published ? 'Produto publicado.' : 'Produto ocultado da vitrine.'); }
    setBusy(false);
  }
  async function deleteProduct(product) {
    if (!window.confirm('Excluir "' + product.name + '" e as referências às suas fotos?')) return;
    setBusy(true); setError(''); setNotice('');
    try {
      for (const media of product.product_images || []) {
        if (media.cloudinary_public_id) {
          await cloudinaryRequest('delete', { mediaId: media.id });
        }
      }
      const { error: deleteError } = await supabase.from('products').delete().eq('id', product.id);
      if (deleteError) throw new Error(deleteError.message);
      if (editingId === product.id) resetForm();
      await loadData();
      setNotice('Produto excluído.');
    } catch (deleteError) {
      setError(`Não foi possível excluir o produto: ${deleteError.message}`);
    } finally {
      setBusy(false);
    }
  }

  async function deleteCategory(category) {
    if (category.count > 0) { setError('Só é possível remover categorias vazias. Reclassifique os produtos antes de excluir.'); return; }
    if (!window.confirm(`Excluir a categoria "${category.name}"? Esta ação não pode ser desfeita.`)) return;
    setBusy(true); setError(''); setNotice('');
    const { error: deleteError } = await supabase.from('categories').delete().eq('id', category.id);
    if (deleteError) setError('Não foi possível remover a categoria: ' + deleteError.message);
    else { await loadData(); setNotice('Categoria removida.'); }
    setBusy(false);
  }
  async function addCategory(event) {
    event.preventDefault(); const name = categoryName.trim(); const slug = slugify(name);
    if (!name || !slug) return;
    setBusy(true); setError(''); setNotice('');
    const { error: categoryError } = await supabase.from('categories').insert({ name, slug, sort_order: categories.length + 1 });
    if (categoryError) setError(categoryError.code === '23505' ? 'Já existe uma categoria com esse nome.' : 'Não foi possível cadastrar a categoria.');
    else { setCategoryName(''); await loadData(); setNotice('Categoria cadastrada.'); }
    setBusy(false);
  }

  const normalizedSearch = productSearch.trim().toLocaleLowerCase('pt-BR');
  const filteredProducts = products.filter(product => {
    const matchesTab = publicationTab === 'featured' ? !!product.featured : publicationTab === 'unfeatured' ? !product.featured : publicationTab === 'hidden' ? !product.published : true;
    const matchesSearch = !normalizedSearch || [product.name, product.slug, product.categories?.name || ''].some(value => String(value).toLocaleLowerCase('pt-BR').includes(normalizedSearch));
    const matchesCategory = categoryFilter === 'all' || product.category_id === categoryFilter;
    const matchesPublication = publicationFilter === 'all' || (publicationFilter === 'published' ? !!product.published : !product.published);
    return matchesTab && matchesSearch && matchesCategory && matchesPublication;
  }).sort((a,b) => a.featured !== b.featured ? (a.featured ? -1 : 1) : (Number(a.featured_order)||999999)-(Number(b.featured_order)||999999));
  const selectedVisible = filteredProducts.filter(product => selectedProducts.includes(product.id));
  const categoryCounts = categories.map(category => ({...category, count: products.filter(product => product.category_id === category.id).length}));
  const emptyCategories = categoryCounts.filter(category => category.count === 0);
  const uncategorizedCount = products.filter(product => !product.category_id).length;
  const pendingMediaCount = products.reduce((total, product) => total + (product.product_images || []).filter(media => !media.cloudinary_url).length, 0);
  async function bulkChangeCategory() {
    if (!selectedVisible.length) return;
    setBusy(true); setError(''); setNotice('');
    for (const product of selectedVisible) {
      const {error: updateError} = await supabase.from('products').update({category_id: bulkCategory || null}).eq('id', product.id);
      if (updateError) { setError('Não foi possível alterar a categoria de todos os produtos: '+updateError.message); setBusy(false); await loadData(); return; }
    }
    await loadData(); setSelectedProducts([]); setNotice('Categoria atualizada para '+selectedVisible.length+' produto(s).'); setBusy(false);
  }
  const allVisibleSelected = filteredProducts.length > 0 && filteredProducts.every(product => selectedProducts.includes(product.id));
  function toggleProductSelection(id) { setSelectedProducts(current => current.includes(id) ? current.filter(item => item !== id) : [...current, id]); }
  function toggleVisibleSelection() {
    setSelectedProducts(current => allVisibleSelected ? current.filter(id => !filteredProducts.some(product => product.id === id)) : [...new Set([...current, ...filteredProducts.map(product => product.id)])]);
  }
  async function bulkUpdate(field, value) {
    if (!selectedVisible.length) return;
    setBusy(true); setError(''); setNotice('');
    let nextFeaturedOrder = products.filter(item => item.featured).reduce((max, item) => Math.max(max, Number(item.featured_order) || 0), 0) + 1;
    for (const product of selectedVisible) {
      const payload = field === 'featured' ? { featured: value, featured_order: value ? (Number(product.featured_order) || nextFeaturedOrder++) : null } : { [field]: value };
      const { error: updateError } = await supabase.from('products').update(payload).eq('id', product.id);
      if (updateError) { setError('Não foi possível atualizar todos os produtos selecionados: ' + updateError.message); setBusy(false); await loadData(); return; }
    }
    await loadData(); setSelectedProducts([]); setNotice(selectedVisible.length + (selectedVisible.length === 1 ? ' produto atualizado.' : ' produtos atualizados.')); setBusy(false);
  }

  return <><main className="admin-main dashboard-page">
    <div className="admin-title-row dashboard-hero"><div className="dashboard-hero-copy"><span className="eyebrow"><ShieldCheck size={14}/> PAINEL RESTRITO</span><h1>Seu catálogo,<br/><em>sob controle.</em></h1><p>Gerencie os produtos que aparecem na vitrine CAN Group.</p></div><div className="admin-title-actions dashboard-quick-actions"><button className="button button-dark" onClick={() => navigate("/adm/resultado")}><ChartNoAxesCombined size={16}/> Resultado da CAN</button><button className="button button-dark" onClick={() => navigate("/adm/vendas")}><ChartNoAxesCombined size={16}/> Controle de vendas</button><button className="button button-outline" onClick={() => navigate("/adm/gastos")}><Wallet size={16}/> Gastos da CAN</button><button className="button button-outline" onClick={() => navigate("/adm/orcamento-3d")}><Calculator size={16}/> Orçamento 3D</button><button className="button button-outline" onClick={() => navigate("/adm/orcamentos")}><Calculator size={16}/> Orçamentos de clientes</button><button className="button infinitepay-admin-link" onClick={() => navigate("/adm/infinitepay")}><span className="infinitepay-button-mark" aria-hidden="true">i</span> InfinitePay</button><button className="button button-outline" onClick={logout}><LogOut size={16}/> Sair</button></div></div>
    <div className="admin-workspace dashboard-workspace">
      <aside className="admin-sidebar dashboard-section-nav" aria-label="Navegação do painel administrativo">
        <span className="admin-sidebar-label">GERENCIAMENTO</span>
        <nav className="admin-sidebar-nav">
          <button type="button" className={activeAdminSection === 'products' ? 'admin-sidebar-link active' : 'admin-sidebar-link'} onClick={() => setActiveAdminSection('products')} aria-current={activeAdminSection === 'products' ? 'page' : undefined}>
            <Package size={18} /><span>Produtos</span>
          </button>
          <button type="button" className={activeAdminSection === 'personalization' ? 'admin-sidebar-link active' : 'admin-sidebar-link'} onClick={() => setActiveAdminSection('personalization')} aria-current={activeAdminSection === 'personalization' ? 'page' : undefined}>
            <Palette size={18} /><span>Personalização</span>
          </button>
          <button type="button" className="admin-sidebar-link" onClick={() => navigate('/adm/resultado')}>
            <ChartNoAxesCombined size={18} /><span>Resultado da CAN</span>
          </button>
          <div className="admin-sidebar-link is-upcoming" aria-disabled="true" title="Área reservada para campanhas futuras">
            <Megaphone size={18} /><span>Campanhas</span><small>Em breve</small>
          </div>
        </nav>
      </aside>
      <div className="admin-workspace-content dashboard-workspace-content">
        {activeAdminSection === 'personalization' ? <SeasonalSettings /> : <>
    <div className="stats-grid dashboard-metrics"><div className="stat-card"><span>Produtos cadastrados</span><strong>{products.length}</strong></div><div className="stat-card"><span>Publicados</span><strong>{products.filter(p => p.published).length}</strong></div><div className="stat-card"><span>Categorias ativas</span><strong>{categories.filter(c => c.active).length}</strong></div><div className="stat-card"><span>Mídias pendentes de migração</span><strong>{pendingMediaCount}</strong></div></div>
    {error && <div className="form-error" role="alert">{error}</div>}{notice && <div className="admin-success" role="status">{notice}</div>}
    <section className="admin-editor dashboard-product-editor">
      <div className="admin-section-heading dashboard-section-heading"><div><h2>{editingId ? 'Editar produto' : 'Cadastrar produto'}</h2><p>Use fotos reais dos itens da CAN Group. Imagens de até 5 MB e vídeos de até 200 MB.</p></div>{editingId && <button className="button button-outline" onClick={resetForm}><X size={16}/> Cancelar edição</button>}</div>
      <form className="product-form dashboard-product-form" onSubmit={saveProduct}>
        <div className="admin-form-grid">
          <label>Nome do produto<input required maxLength={140} value={form.name} onChange={e => setForm({...form, name:e.target.value, slug: editingId ? form.slug : slugify(e.target.value)})} placeholder="Ex.: Chaveiro personalizado"/></label>
          <label>Slug / endereço<input required value={form.slug} onChange={e => setForm({...form, slug:slugify(e.target.value)})} placeholder="chaveiro-personalizado"/></label>
          <label>Categoria<select value={form.category_id} onChange={e => setForm({...form, category_id:e.target.value})}><option value="">Sem categoria</option>{categories.map(c => <option key={c.id} value={c.id}>{c.name}</option>)}</select></label>
          <label>Preço<select value={form.price_mode} onChange={e => setForm({...form, price_mode:e.target.value, price:e.target.value === 'quote' ? '' : form.price})}><option value="fixed">Preço fixo</option><option value="quote">Sob consulta</option></select></label>
          {form.price_mode === 'fixed' && <label>Preço (R$)<input type="number" min="0" step="0.01" required value={form.price} onChange={e => setForm({...form, price:e.target.value})} placeholder="8,00"/></label>}
          <label>Disponibilidade<select value={form.availability} onChange={e => setForm({...form, availability:e.target.value})}><option value="available">Disponível</option><option value="made_to_order">Sob encomenda</option><option value="unavailable">Indisponível</option></select></label>
          <label>Quantidade em estoque (opcional)<input type="number" min="0" step="1" value={form.stock_quantity} onChange={e => setForm({...form, stock_quantity:e.target.value})} placeholder="Deixe vazio se não controlar"/></label>
          <label className="admin-file-field"><span><ImagePlus size={17}/> Fotos e vídeo do produto</span><input type="file" accept="image/jpeg,image/png,image/webp,image/avif,video/mp4,video/webm" multiple onChange={e => setFiles(Array.from(e.target.files || []))}/><small>{files.length ? files.map(f => f.name).join(', ') : 'Selecione várias imagens (até 5 MB cada) e/ou vídeos MP4/WebM (até 200 MB cada). Novos arquivos serão adicionados à galeria.'}</small></label>
          {editingId && existingMedia.length > 0 && <div className="admin-existing-media"><strong>Mídias cadastradas</strong><div className="admin-existing-media-grid">{existingMedia.map(media => { const mediaUrl = productMediaUrl(media, 320); return <div className="admin-existing-media-item" key={media.id}>{mediaUrl ? (media.media_type === 'video' ? <video src={mediaUrl} muted playsInline /> : <img src={mediaUrl} alt={media.alt_text || form.name} />) : <div className="image-placeholder"><ImagePlus size={22}/><small>Arquivo antigo indisponível</small></div>}<span>{media.media_type === 'video' ? 'Vídeo' : 'Imagem'}</span>{!media.cloudinary_url && <small className="admin-media-pending">Pendente de migração</small>}<button type="button" className="admin-media-remove" onClick={() => removeProductMedia(media)} disabled={busy} aria-label="Remover mídia"><Trash2 size={14}/> Remover</button></div>; })}</div></div>}
        </div>
        <label>Descrição<textarea rows="4" maxLength={3000} value={form.description} onChange={e => setForm({...form, description:e.target.value})} placeholder="Descreva materiais, dimensões e opções de personalização."/></label>
        <label>Cores disponíveis<input value={form.available_colors} onChange={e => setForm({...form, available_colors:e.target.value})} placeholder="Ex.: Preto, Branco, Verde oliva, Rosa"/><small>Separe as cores por vírgula. Elas serão exibidas no anúncio.</small></label>
        <section className="admin-print-details">
          <div><h3>Dados internos de impressão 3D</h3><p>Visíveis somente para administradores; não aparecem no catálogo público.</p></div>
          <div className="admin-form-grid">
            <label>Link do MakerWorld<input type="url" value={form.makerworld_url} onChange={e => setForm({...form, makerworld_url:e.target.value})} placeholder="https://makerworld.com/..." /></label>
            <label>Peso da peça (gramas)<input type="number" min="0" step="0.01" value={form.filament_weight_g} onChange={e => setForm({...form, filament_weight_g:e.target.value})} placeholder="Ex.: 24.5" /></label>
          </div>
          <div className="admin-form-grid admin-print-time-grid">
            <label>Tempo de impressão — horas<input type="number" min="0" step="1" value={form.print_time_hours} onChange={e => setForm({...form, print_time_hours:e.target.value})} placeholder="Ex.: 2" /></label>
            <label>Tempo de impressão — minutos<input type="number" min="0" max="59" step="1" value={form.print_time_minutes} onChange={e => setForm({...form, print_time_minutes:e.target.value})} placeholder="Ex.: 30" /></label>
          </div>
        </section>
        <div className="admin-checkboxes"><label><input type="checkbox" checked={form.customization_enabled} onChange={e => setForm({...form, customization_enabled:e.target.checked})}/> Permite personalização</label><label><input type="checkbox" checked={form.featured} onChange={e => setForm({...form, featured:e.target.checked})}/> Destacar na vitrine</label><label><input type="checkbox" checked={form.published} onChange={e => setForm({...form, published:e.target.checked})}/> Publicar na vitrine</label></div>
        <div className="admin-form-actions"><button className="button button-dark" disabled={busy}><Save size={16}/>{busy ? 'Salvando...' : editingId ? 'Salvar alterações' : 'Cadastrar produto'}</button><button type="button" className="button button-outline" onClick={resetForm} disabled={busy}>Limpar formulário</button></div>
      </form>
      {editingId && <ProductOptionsAdmin key={editingId} productId={editingId} disabled={busy} />}
    </section>
    <section className="admin-categories dashboard-categories"><div><h2>Categorias</h2><p>Crie categorias para organizar a vitrine.</p></div><form onSubmit={addCategory}><input value={categoryName} onChange={e => setCategoryName(e.target.value)} required maxLength={80} placeholder="Nova categoria"/><button className="button button-dark" disabled={busy}><PackagePlus size={16}/> Adicionar</button></form><div className="admin-category-list">{categoryCounts.map(c => <span key={c.id} className="admin-category-item"><strong>{c.name}</strong><small>{c.count} produto(s)</small>{!c.active && ' (inativa)'}<button type="button" className="admin-category-delete" onClick={() => deleteCategory(c)} disabled={busy || c.count > 0} title={c.count > 0 ? 'Reclassifique os produtos para remover' : 'Remover categoria'} aria-label={'Remover categoria '+c.name}>Remover</button></span>)}<span className={uncategorizedCount ? 'category-count-warning' : ''}><strong>Sem categoria</strong><small>{uncategorizedCount} produto(s)</small></span></div>
      {emptyCategories.length > 0 && <p className="category-admin-note">{emptyCategories.length} categoria(s) ainda sem produtos: {emptyCategories.map(item=>item.name).join(', ')}.</p>}</section>
    <section className="admin-products dashboard-publications"><div className="admin-section-heading"><div><h2>Gerenciamento de publicações</h2><p>Encontre, edite, destaque e controle a visibilidade dos produtos em um só lugar.</p></div><button className="button button-outline" onClick={loadData} disabled={busy}><RefreshCw size={15}/> Atualizar</button></div>
      <div className="publication-overview dashboard-publication-overview">
<button type="button" className={publicationTab === 'featured' ? 'publication-stat active' : 'publication-stat'} onClick={() => setPublicationTab('featured')}><span>Destacados</span><strong>{products.filter(p => p.featured).length}</strong></button>
<button type="button" className={publicationTab === 'unfeatured' ? 'publication-stat active' : 'publication-stat'} onClick={() => setPublicationTab('unfeatured')}><span>Não destacados</span><strong>{products.filter(p => !p.featured).length}</strong></button>
<button type="button" className={publicationTab === 'all' ? 'publication-stat active' : 'publication-stat'} onClick={() => setPublicationTab('all')}><span>Todos</span><strong>{products.length}</strong></button>
<button type="button" className={publicationTab === 'hidden' ? 'publication-stat active' : 'publication-stat'} onClick={() => setPublicationTab('hidden')}><span>Ocultos</span><strong>{products.filter(p => !p.published).length}</strong></button></div>
<div className="publication-toolbar dashboard-publication-toolbar">
<label className="publication-search"><Search size={17}/><input value={productSearch} onChange={event => setProductSearch(event.target.value)} placeholder="Buscar por nome, slug ou categoria..."/></label>
<label className="publication-filter"><span>Categoria</span><select value={categoryFilter} onChange={event => setCategoryFilter(event.target.value)}><option value="all">Todas</option>{categories.map(category => <option key={category.id} value={category.id}>{category.name}</option>)}</select></label>
<label className="publication-filter"><span>Visibilidade</span><select value={publicationFilter} onChange={event => setPublicationFilter(event.target.value)}><option value="all">Todas</option><option value="published">Publicados</option><option value="hidden">Ocultos</option></select></label></div>
<div className="publication-bulkbar dashboard-publication-bulkbar">
<label className="publication-select-all"><input type="checkbox" checked={allVisibleSelected} onChange={toggleVisibleSelection} disabled={!filteredProducts.length}/> Selecionar resultados ({selectedVisible.length}/{filteredProducts.length})</label>
<div className="publication-bulk-actions">
<button type="button" className="button button-outline" onClick={() => bulkUpdate('featured', true)} disabled={busy || !selectedVisible.length}>Destacar</button>
<button type="button" className="button button-outline" onClick={() => bulkUpdate('featured', false)} disabled={busy || !selectedVisible.some(p => p.featured)}>Remover destaque</button>
<button type="button" className="button button-outline" onClick={() => bulkUpdate('published', true)} disabled={busy || !selectedVisible.length}>Publicar</button>
<button type="button" className="button button-outline" onClick={() => bulkUpdate('published', false)} disabled={busy || !selectedVisible.length}>Ocultar</button>
</div><div className="publication-bulk-category"><label>Alterar categoria dos selecionados<select value={bulkCategory} onChange={event=>setBulkCategory(event.target.value)}><option value="">Sem categoria</option>{categories.map(item=><option key={item.id} value={item.id}>{item.name}</option>)}</select></label><button type="button" className="button button-outline" onClick={bulkChangeCategory} disabled={busy || !selectedVisible.length}>Aplicar categoria</button></div></div><DndContext sensors={sensors} collisionDetection={closestCenter}
        onDragEnd={({ active, over }) => { if (over && active.id !== over.id) reorderFeatured(active.id, over.id); }}>
        <SortableContext
          items={filteredProducts.filter(item => item.featured).map(item => item.id)}
          strategy={verticalListSortingStrategy}>
          <div className="admin-product-list">{filteredProducts.map(p => p.featured
            ? <SortableFeaturedRow key={p.id} product={p}><label className="publication-row-check" onClick={event => event.stopPropagation()}><input type="checkbox" checked={selectedProducts.includes(p.id)} onChange={() => toggleProductSelection(p.id)} aria-label={"Selecionar " + p.name}/></label><div className="admin-product-thumb">{productMediaUrl(p.product_images?.find(media => media.cloudinary_url), 160) ? <img src={productMediaUrl(p.product_images.find(media => media.cloudinary_url), 160)} alt=""/> : <ImagePlus size={22}/>}</div><div className="admin-product-copy"><strong>{p.name}</strong><small>{p.categories?.name || 'Sem categoria'} · {p.price_mode === 'quote' ? 'Sob consulta' : formatCurrency(p.price)}</small><span className={p.published ? 'admin-status published' : 'admin-status'}>{p.published ? 'Publicado' : 'Oculto'}</span><span className={p.product_options?.some(option => option.active !== false) ? 'admin-options-status configured' : 'admin-options-status'}>{p.product_options?.filter(option => option.active !== false).length ? (p.product_options.filter(option => option.active !== false).length === 1 ? '1 opção configurada' : p.product_options.filter(option => option.active !== false).length + ' opções configuradas') : 'Sem opções de kit'}</span>{(getProductPrintDetails(p)?.makerworld_url || getProductPrintDetails(p)?.filament_weight_g != null || getProductPrintDetails(p)?.print_time_hours != null || getProductPrintDetails(p)?.print_time_minutes != null) && <div className="admin-product-print-summary">{getProductPrintDetails(p)?.makerworld_url && <a href={getProductPrintDetails(p).makerworld_url} target="_blank" rel="noreferrer">Abrir MakerWorld</a>}{getProductPrintDetails(p)?.filament_weight_g != null && <span><strong>{Number(getProductPrintDetails(p).filament_weight_g).toLocaleString('pt-BR', { maximumFractionDigits: 2 })} g</strong> de filamento</span>}{(getProductPrintDetails(p)?.print_time_hours != null || getProductPrintDetails(p)?.print_time_minutes != null) && <span><strong>{Number(getProductPrintDetails(p)?.print_time_hours || 0)}h {String(Number(getProductPrintDetails(p)?.print_time_minutes || 0)).padStart(2, '0')}min</strong> de impressão</span>}</div>}</div><div className="admin-product-actions"><button className="button button-outline" onClick={() => editProduct(p)} disabled={busy}><Pencil size={15}/> Editar</button><button className="button button-outline" onClick={() => setPublished(p, !p.published)} disabled={busy}>{p.published ? 'Ocultar' : 'Publicar'}</button>{p.featured && <><button className="button button-outline featured-order-button" title="Mover para cima" aria-label="Mover destaque para cima" onClick={() => moveFeatured(p,-1)} disabled={busy || products.filter(item=>item.featured).sort((a,b)=>(Number(a.featured_order)||999999)-(Number(b.featured_order)||999999))[0]?.id===p.id}><ArrowUp size={14}/></button><button className="button button-outline featured-order-button" title="Mover para baixo" aria-label="Mover destaque para baixo" onClick={() => moveFeatured(p,1)} disabled={busy || products.filter(item=>item.featured).sort((a,b)=>(Number(a.featured_order)||999999)-(Number(b.featured_order)||999999)).at(-1)?.id===p.id}><ArrowDown size={14}/></button></>}<button className={p.featured ? "button button-featured is-featured" : "button button-featured"} onClick={() => setFeatured(p, !p.featured)} disabled={busy} aria-pressed={!!p.featured}><Star size={14} fill={p.featured ? "currentColor" : "none"}/>{p.featured ? "Em destaque" : "Destacar"}</button><button className="admin-delete-button" aria-label={'Excluir ' + p.name} onClick={() => deleteProduct(p)} disabled={busy}><Trash2 size={16}/></button></div></SortableFeaturedRow>
            : <article className="admin-product-row" key={p.id}><label className="publication-row-check" onClick={event => event.stopPropagation()}><input type="checkbox" checked={selectedProducts.includes(p.id)} onChange={() => toggleProductSelection(p.id)} aria-label={"Selecionar " + p.name}/></label><div className="admin-product-thumb">{productMediaUrl(p.product_images?.find(media => media.cloudinary_url), 160) ? <img src={productMediaUrl(p.product_images.find(media => media.cloudinary_url), 160)} alt=""/> : <ImagePlus size={22}/>}</div><div className="admin-product-copy"><strong>{p.name}</strong><small>{p.categories?.name || 'Sem categoria'} · {p.price_mode === 'quote' ? 'Sob consulta' : formatCurrency(p.price)}</small><span className={p.published ? 'admin-status published' : 'admin-status'}>{p.published ? 'Publicado' : 'Oculto'}</span><span className={p.product_options?.some(option => option.active !== false) ? 'admin-options-status configured' : 'admin-options-status'}>{p.product_options?.filter(option => option.active !== false).length ? (p.product_options.filter(option => option.active !== false).length + ' opção(ões) configurada(s)') : 'Sem opções de kit'}</span>{(getProductPrintDetails(p)?.makerworld_url || getProductPrintDetails(p)?.filament_weight_g != null || getProductPrintDetails(p)?.print_time_hours != null || getProductPrintDetails(p)?.print_time_minutes != null) && <div className="admin-product-print-summary">{getProductPrintDetails(p)?.makerworld_url && <a href={getProductPrintDetails(p).makerworld_url} target="_blank" rel="noreferrer">Abrir MakerWorld</a>}{getProductPrintDetails(p)?.filament_weight_g != null && <span><strong>{Number(getProductPrintDetails(p).filament_weight_g).toLocaleString('pt-BR', { maximumFractionDigits: 2 })} g</strong> de filamento</span>}{(getProductPrintDetails(p)?.print_time_hours != null || getProductPrintDetails(p)?.print_time_minutes != null) && <span><strong>{Number(getProductPrintDetails(p)?.print_time_hours || 0)}h {String(Number(getProductPrintDetails(p)?.print_time_minutes || 0)).padStart(2, '0')}min</strong> de impressão</span>}</div>}</div><div className="admin-product-actions"><button className="button button-outline" onClick={() => editProduct(p)} disabled={busy}><Pencil size={15}/> Editar</button><button className="button button-outline" onClick={() => setPublished(p, !p.published)} disabled={busy}>{p.published ? 'Ocultar' : 'Publicar'}</button>{p.featured && <><button className="button button-outline featured-order-button" title="Mover para cima" aria-label="Mover destaque para cima" onClick={() => moveFeatured(p,-1)} disabled={busy || products.filter(item=>item.featured).sort((a,b)=>(Number(a.featured_order)||999999)-(Number(b.featured_order)||999999))[0]?.id===p.id}><ArrowUp size={14}/></button><button className="button button-outline featured-order-button" title="Mover para baixo" aria-label="Mover destaque para baixo" onClick={() => moveFeatured(p,1)} disabled={busy || products.filter(item=>item.featured).sort((a,b)=>(Number(a.featured_order)||999999)-(Number(b.featured_order)||999999)).at(-1)?.id===p.id}><ArrowDown size={14}/></button></>}<button className={p.featured ? "button button-featured is-featured" : "button button-featured"} onClick={() => setFeatured(p, !p.featured)} disabled={busy} aria-pressed={!!p.featured}><Star size={14} fill={p.featured ? "currentColor" : "none"}/>{p.featured ? "Em destaque" : "Destacar"}</button><button className="admin-delete-button" aria-label={'Excluir ' + p.name} onClick={() => deleteProduct(p)} disabled={busy}><Trash2 size={16}/></button></div></article>
          )}</div>
        </SortableContext>
      </DndContext>
      {!filteredProducts.length && <div className="empty-state"><PackagePlus size={24}/><h3>Nenhuma publicação encontrada</h3><p>Altere os filtros ou cadastre um novo produto para começar.</p></div>}
    </section>
        </>}
      </div>
    </div>
  </main></>;
}
