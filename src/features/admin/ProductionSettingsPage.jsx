import { useEffect, useMemo, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { ArrowLeft, Cpu, Pencil, Plus, Save, Settings2, Trash2, Power, Sparkles, X } from 'lucide-react';
import Header from '../../components/Header.jsx';
import { supabase } from '../../lib/supabase.js';
import { calculateProductionUnitCost } from '../../lib/production.js';
import '../../styles/resultado.css';

const monthStart = () => { const d = new Date(); d.setMinutes(d.getMinutes() - d.getTimezoneOffset()); return d.toISOString().slice(0, 7) + '-01'; };
const money = value => Number(value || 0).toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' });
const blankPrinter = () => ({ name: '', printer_type: 'FDM', brand: '', model: '', power_watts: '120', kwh_price: '0.95', machine_hour_cost: '1.00', notes: '' });
const blankProfile = () => ({ product_id: '', printer_id: '', filament_type_id: '', effective_from: monthStart(), waste_percent: '5', packaging_cost: '0', glue_cost: '0', other_cost: '0', labor_minutes: '0', labor_hour_cost: '0', is_default: true, notes: '' });
const detailsOf = product => Array.isArray(product.product_print_details) ? product.product_print_details[0] : product.product_print_details;

export default function ProductionSettingsPage() {
  const [printers, setPrinters] = useState([]);
  const [products, setProducts] = useState([]);
  const [filaments, setFilaments] = useState([]);
  const [profiles, setProfiles] = useState([]);
  const [printerForm, setPrinterForm] = useState(blankPrinter);
  const [profileForm, setProfileForm] = useState(blankProfile);
  const [editingPrinterId, setEditingPrinterId] = useState(null);
  const [editingProfileId, setEditingProfileId] = useState(null);
  const [busy, setBusy] = useState(false);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  const navigate = useNavigate();

  async function loadData() {
    setLoading(true); setError('');
    const results = await Promise.all([
      supabase.from('printers').select('*').order('name'),
      supabase.from('products').select('id,name,product_print_details(filament_weight_g,print_time_hours,print_time_minutes)').order('name'),
      supabase.from('filament_types').select('id,name,material,spool_weight_g,spool_price,active').eq('active', true).order('name'),
      supabase.from('product_production_profiles').select('*,products(name),printers(name),filament_types(name)').order('effective_from', { ascending: false })
    ]);
    const failed = results.find(result => result.error);
    if (failed) setError('Não foi possível carregar as configurações. A migration de múltiplas impressoras ainda precisa ser aplicada no Supabase de Preview. ' + failed.error.message);
    else {
      setPrinters(results[0].data || []);
      setProducts(results[1].data || []);
      setFilaments(results[2].data || []);
      setProfiles(results[3].data || []);
      setProfileForm(current => ({ ...current, printer_id: current.printer_id || results[0].data?.find(item => item.active)?.id || '', filament_type_id: current.filament_type_id || results[2].data?.[0]?.id || '' }));
    }
    setLoading(false);
  }
  useEffect(() => { void loadData(); }, []);

  async function savePrinter(event) {
    event.preventDefault(); setBusy(true); setError(''); setNotice('');
    const payload = {
      name: printerForm.name.trim(), printer_type: printerForm.printer_type, brand: printerForm.brand.trim() || null, model: printerForm.model.trim() || null,
      power_watts: Number(printerForm.power_watts), kwh_price: Number(printerForm.kwh_price),
      machine_hour_cost: Number(printerForm.machine_hour_cost), notes: printerForm.notes.trim() || null
    };
    if (!payload.name || Object.entries(payload).some(([key, value]) => ['power_watts','kwh_price','machine_hour_cost'].includes(key) && (!Number.isFinite(value) || value < 0))) {
      setError('Informe o nome e valores válidos para a impressora.'); setBusy(false); return;
    }
    const { error: saveError } = editingPrinterId
      ? await supabase.from('printers').update(payload).eq('id', editingPrinterId)
      : await supabase.from('printers').insert(payload);
    if (saveError) setError('Não foi possível salvar a impressora: ' + saveError.message);
    else { const wasEditing = Boolean(editingPrinterId); setPrinterForm(blankPrinter()); setEditingPrinterId(null); await loadData(); setNotice(wasEditing ? 'Impressora atualizada. Custos já gravados nas vendas não mudam.' : 'Impressora cadastrada.'); }
    setBusy(false);
  }

  async function saveProfile(event) {
    event.preventDefault(); setBusy(true); setError(''); setNotice('');
    const product = products.find(item => item.id === profileForm.product_id);
    const details = product && detailsOf(product);
    const alreadyRegistered = profiles.some(profile => profile.product_id === profileForm.product_id && profile.printer_id === profileForm.printer_id && profile.id !== editingProfileId);
    if (alreadyRegistered) {
      setError('Este produto já possui uma ficha cadastrada para a impressora selecionada. Edite a ficha existente para alterar seus dados.');
      setBusy(false);
      return;
    }
    if (!product || !details || !Number(details.filament_weight_g) || (!Number(details.print_time_hours) && !Number(details.print_time_minutes))) {
      setError('O produto precisa ter peso de filamento e tempo de impressão preenchidos no cadastro antes de configurar o custo automático.'); setBusy(false); return;
    }
    const payload = {
      product_id: profileForm.product_id, printer_id: profileForm.printer_id,
      filament_type_id: profileForm.filament_type_id, effective_from: profileForm.effective_from,
      waste_percent: Number(profileForm.waste_percent), packaging_cost: Number(profileForm.packaging_cost),
      glue_cost: Number(profileForm.glue_cost), other_cost: Number(profileForm.other_cost),
      labor_minutes: Number(profileForm.labor_minutes), labor_hour_cost: Number(profileForm.labor_hour_cost),
      is_default: Boolean(profileForm.is_default), notes: profileForm.notes.trim() || null, active: true
    };
    const numeric = ['waste_percent','packaging_cost','glue_cost','other_cost','labor_minutes','labor_hour_cost'];
    if (!payload.printer_id || !payload.filament_type_id || !payload.effective_from || numeric.some(key => !Number.isFinite(payload[key]) || payload[key] < 0)) {
      setError('Confira impressora, filamento, vigência e custos adicionais.'); setBusy(false); return;
    }
    const { error: saveError } = await supabase.from('product_production_profiles').upsert(payload, { onConflict: 'product_id,printer_id,effective_from' });
    if (saveError) setError('Não foi possível salvar a ficha automática: ' + saveError.message);
    else { const wasEditing = Boolean(editingProfileId); setProfileForm(current => ({ ...blankProfile(), printer_id: current.printer_id, filament_type_id: current.filament_type_id })); setEditingProfileId(null); await loadData(); setNotice(wasEditing ? 'Ficha automática atualizada. Vendas antigas mantêm o custo histórico já gravado.' : 'Ficha automática salva. Novas vendas usarão o custo vigente.'); }
    setBusy(false);
  }

  function editPrinter(printer) {
    setEditingPrinterId(printer.id); setError(''); setNotice('');
    setPrinterForm({
      name: printer.name || '', printer_type: printer.printer_type || 'FDM', brand: printer.brand || '',
      model: printer.model || '', power_watts: String(printer.power_watts ?? ''), kwh_price: String(printer.kwh_price ?? ''),
      machine_hour_cost: String(printer.machine_hour_cost ?? ''), notes: printer.notes || ''
    });
    window.scrollTo({ top: 0, behavior: 'smooth' });
  }

  // Editar preenche o formulário: salvar na mesma vigência corrige o perfil;
  // trocar a vigência cria um novo e preserva o histórico anterior.
  function editProfile(profile) {
    setEditingProfileId(profile.id); setError(''); setNotice('');
    setProfileForm({
      product_id: profile.product_id, printer_id: profile.printer_id, filament_type_id: profile.filament_type_id,
      effective_from: String(profile.effective_from).slice(0, 10), waste_percent: String(profile.waste_percent ?? '5'),
      packaging_cost: String(profile.packaging_cost ?? '0'), glue_cost: String(profile.glue_cost ?? '0'),
      other_cost: String(profile.other_cost ?? '0'), labor_minutes: String(profile.labor_minutes ?? '0'),
      labor_hour_cost: String(profile.labor_hour_cost ?? '0'), is_default: Boolean(profile.is_default), notes: profile.notes || ''
    });
    window.scrollTo({ top: 0, behavior: 'smooth' });
  }

  const hasPrintDetails = product => {
    const details = detailsOf(product);
    return Boolean(details && Number(details.filament_weight_g) > 0 && (Number(details.print_time_hours) > 0 || Number(details.print_time_minutes) > 0));
  };
  // A pendência é específica da impressora selecionada: uma ficha em outra
  // máquina não impede o cadastro, mas a mesma combinação não deve duplicar.
  const productsWithoutSelectedPrinterProfile = products.filter(product =>
    !profiles.some(profile => profile.product_id === product.id && profile.printer_id === profileForm.printer_id));
  const selectableProducts = products.filter(product =>
    !profiles.some(profile => profile.product_id === product.id && profile.printer_id === profileForm.printer_id && profile.id !== editingProfileId));
  const bulkCandidates = productsWithoutSelectedPrinterProfile.filter(hasPrintDetails);
  const bulkIgnored = productsWithoutSelectedPrinterProfile.length - bulkCandidates.length;

  async function applyDefaultProfiles() {
    const printer = printers.find(item => item.id === profileForm.printer_id && item.active) || printers.find(item => item.active);
    const filament = filaments.find(item => item.id === profileForm.filament_type_id) || filaments[0];
    if (!printer || !filament) { setError('Cadastre uma impressora ativa e um filamento antes de aplicar o padrão.'); return; }
    if (!bulkCandidates.length) { setNotice('Nenhum produto sem ficha padrão com peso e tempo de impressão. ' + bulkIgnored + ' produto(s) ignorado(s) por falta de peso/tempo.'); return; }
    const numeric = ['waste_percent','packaging_cost','glue_cost','other_cost','labor_minutes','labor_hour_cost'];
    if (numeric.some(key => !Number.isFinite(Number(profileForm[key])) || Number(profileForm[key]) < 0)) {
      setError('Confira os custos adicionais do formulário antes de aplicar o padrão.'); return;
    }
    if (!window.confirm('Criar ficha automática padrão para ' + bulkCandidates.length + ' produto(s), usando ' + printer.name + ' e ' + filament.name + '? ' + bulkIgnored + ' produto(s) sem peso/tempo serão ignorados. Perfis existentes não são duplicados.')) return;
    setBusy(true); setError(''); setNotice('');
    const payload = bulkCandidates.map(product => ({
      product_id: product.id, printer_id: printer.id, filament_type_id: filament.id,
      effective_from: profileForm.effective_from || monthStart(),
      waste_percent: Number(profileForm.waste_percent || 5), packaging_cost: Number(profileForm.packaging_cost || 0),
      glue_cost: Number(profileForm.glue_cost || 0), other_cost: Number(profileForm.other_cost || 0),
      labor_minutes: Number(profileForm.labor_minutes || 0), labor_hour_cost: Number(profileForm.labor_hour_cost || 0),
      is_default: true, notes: profileForm.notes.trim() || null, active: true
    }));
    const { error: saveError } = await supabase.from('product_production_profiles')
      .upsert(payload, { onConflict: 'product_id,printer_id,effective_from' });
    if (saveError) setError('Não foi possível aplicar o padrão: ' + saveError.message);
    else { await loadData(); setNotice(payload.length + ' ficha(s) automática(s) criada(s). ' + bulkIgnored + ' produto(s) ignorado(s) por falta de peso/tempo de impressão.'); }
    setBusy(false);
  }

  async function removeProfile(profile) {
    if (!window.confirm('Remover a ficha de produção de "' + (profile.products?.name || 'produto') + '" nesta impressora? Os custos já gravados nas vendas não serão alterados.')) return;
    setBusy(true); setError(''); setNotice('');
    const { error: deleteError } = await supabase.from('product_production_profiles').delete().eq('id', profile.id);
    if (deleteError) setError('Não foi possível remover a ficha: ' + deleteError.message);
    else { await loadData(); setNotice('Ficha de produção removida. O histórico de vendas foi preservado.'); }
    setBusy(false);
  }

  async function togglePrinter(printer) {
    const nextActive = !printer.active;
    if (!nextActive && !window.confirm('Desativar "' + (printer.brand ? printer.brand + ' ' : '') + (printer.model || printer.name) + '"? Os perfis e custos históricos serão preservados.')) return;
    setBusy(true); setError(''); setNotice('');
    const { error: updateError } = await supabase.from('printers').update({ active: nextActive }).eq('id', printer.id);
    if (updateError) setError('Não foi possível atualizar a impressora: ' + updateError.message);
    else { await loadData(); setNotice(nextActive ? 'Impressora reativada.' : 'Impressora desativada.'); }
    setBusy(false);
  }

  const selectedProduct = products.find(item => item.id === profileForm.product_id);
  const selectedDetails = selectedProduct && detailsOf(selectedProduct);
  const estimate = useMemo(() => {
    const filament = filaments.find(item => item.id === profileForm.filament_type_id);
    const printer = printers.find(item => item.id === profileForm.printer_id);
    if (!filament || !printer || !selectedDetails) return null;
    return calculateProductionUnitCost({
      details: selectedDetails,
      profile: {
        waste_percent: profileForm.waste_percent,
        labor_minutes: profileForm.labor_minutes,
        labor_hour_cost: profileForm.labor_hour_cost,
        packaging_cost: profileForm.packaging_cost,
        glue_cost: profileForm.glue_cost,
        other_cost: profileForm.other_cost,
      },
      printer,
      filament,
    })?.unitCost ?? null;
  }, [filaments, profileForm, printers, selectedDetails]);

  return <>
    <Header admin/>
    <main className="admin-main resultado-main">
      <div className="admin-title-row resultado-heading">
        <div><button className="sales-back" type="button" onClick={() => navigate('/adm/resultado')}><ArrowLeft size={15}/> Resultado da CAN</button><span className="eyebrow"><Settings2 size={14}/> CONFIGURAÇÃO DE PRODUÇÃO</span><h1>Produção<br/><em>inteligente.</em></h1><p>Cadastre máquinas e defina como cada produto é produzido em cada impressora.</p></div>
      </div>
      {error && <div className="resultado-alert error" role="alert">{error}</div>}
      {notice && <div className="resultado-alert success" role="status">{notice}</div>}
      <section className="resultado-panel">
        <div className="resultado-panel-heading"><div><span className="eyebrow">PARQUE DE MÁQUINAS</span><h2>Suas <em>impressoras.</em></h2><p>Cada máquina pode ter consumo, tarifa de energia e reserva de manutenção próprios.</p></div></div>
        <form className="resultado-form" onSubmit={savePrinter}>
          <label>Nome da impressora<input required value={printerForm.name} onChange={e => setPrinterForm(v => ({ ...v, name: e.target.value }))} placeholder="Ex.: Impressora principal"/></label>
          <label>Tipo de impressora<select required value={printerForm.printer_type} onChange={e => setPrinterForm(v => ({ ...v, printer_type: e.target.value }))}><option value="FDM">FDM (filamento)</option><option value="Resina">Resina (SLA/MSLA)</option><option value="Outro">Outro</option></select></label>
          <label>Marca<input value={printerForm.brand} onChange={e => setPrinterForm(v => ({ ...v, brand: e.target.value }))} placeholder="Ex.: Bambu Lab, Creality"/></label>
          <label>Modelo<input value={printerForm.model} onChange={e => setPrinterForm(v => ({ ...v, model: e.target.value }))} placeholder="Ex.: Bambu Lab A1"/></label>
          <label>Potência média (W)<input type="number" min="0" step="0.1" required value={printerForm.power_watts} onChange={e => setPrinterForm(v => ({ ...v, power_watts: e.target.value }))}/></label>
          <label>Tarifa de energia (R$/kWh)<input type="number" min="0" step="0.0001" required value={printerForm.kwh_price} onChange={e => setPrinterForm(v => ({ ...v, kwh_price: e.target.value }))}/></label>
          <label>Reserva de manutenção/depreciação (R$/h)<input type="number" min="0" step="0.0001" required value={printerForm.machine_hour_cost} onChange={e => setPrinterForm(v => ({ ...v, machine_hour_cost: e.target.value }))}/></label>
          <label className="full">Observações<input value={printerForm.notes} onChange={e => setPrinterForm(v => ({ ...v, notes: e.target.value }))} placeholder="Opcional"/></label>
          <button className="button button-primary" disabled={busy}>{editingPrinterId ? <><Save size={16}/> Salvar edição da impressora</> : <><Plus size={16}/> Cadastrar impressora</>}</button>
          {editingPrinterId && <button className="button button-outline" type="button" disabled={busy} onClick={() => { setEditingPrinterId(null); setPrinterForm(blankPrinter()); }}><X size={16}/> Cancelar edição</button>}
        </form>
        {printers.length > 0 && <div className="resultado-cost-list">{printers.map(printer => <article key={printer.id}><div><strong>{printer.brand ? printer.brand + ' · ' : ''}{printer.model || printer.name} · {printer.printer_type || 'FDM'}</strong><small>{printer.name} · {printer.power_watts} W · {money(printer.kwh_price)}/kWh · {money(printer.machine_hour_cost)}/hora · {printer.active ? 'Ativa' : 'Inativa'}</small></div><div className="resultado-row-actions"><button type="button" className="button button-outline" disabled={busy} onClick={() => editPrinter(printer)}><Pencil size={14}/> Editar</button><button type="button" className="button button-outline" disabled={busy} onClick={() => void togglePrinter(printer)}><Power size={14}/>{printer.active ? 'Desativar' : 'Reativar'}</button></div></article>)}</div>}
      </section>
      <section className="resultado-panel">
        <div className="resultado-panel-heading"><div><span className="eyebrow">FICHA TÉCNICA AUTOMÁTICA</span><h2>Vincular produto e <em>máquina.</em></h2><p>O peso e o tempo vêm do cadastro do produto. O custo é calculado com a bobina e a impressora selecionadas.</p></div></div>
        <form className="resultado-form" onSubmit={saveProfile}>
          <label className="full">Produto<select required value={profileForm.product_id} onChange={e => setProfileForm(v => ({ ...v, product_id: e.target.value }))}><option value="">Selecione o produto</option>{selectableProducts.map(product => <option key={product.id} value={product.id}>{product.name}</option>)}</select></label>
          <label>Impressora<select required value={profileForm.printer_id} onChange={e => setProfileForm(v => ({ ...v, printer_id: e.target.value }))}><option value="">Selecione a máquina</option>{printers.filter(item => item.active).map(item => <option key={item.id} value={item.id}>{item.name}</option>)}</select></label>
          <label>Filamento<select required value={profileForm.filament_type_id} onChange={e => setProfileForm(v => ({ ...v, filament_type_id: e.target.value }))}><option value="">Selecione a bobina</option>{filaments.map(item => <option key={item.id} value={item.id}>{item.name} · {item.material}</option>)}</select></label>
          <label>Vigência a partir de<input type="date" required value={profileForm.effective_from} onChange={e => setProfileForm(v => ({ ...v, effective_from: e.target.value }))}/></label>
          <label className="full"><span><input type="checkbox" checked={profileForm.is_default} onChange={e => setProfileForm(v => ({ ...v, is_default: e.target.checked }))}/> Usar esta combinação como padrão para calcular novas vendas</span></label>
          <label>Desperdício (%)<input type="number" min="0" max="200" step="0.1" value={profileForm.waste_percent} onChange={e => setProfileForm(v => ({ ...v, waste_percent: e.target.value }))}/></label>
          <label>Embalagem (R$/peça)<input type="number" min="0" step="0.0001" value={profileForm.packaging_cost} onChange={e => setProfileForm(v => ({ ...v, packaging_cost: e.target.value }))}/></label>
          <label>Cola/consumíveis (R$/peça)<input type="number" min="0" step="0.0001" value={profileForm.glue_cost} onChange={e => setProfileForm(v => ({ ...v, glue_cost: e.target.value }))}/></label>
          <label>Outros custos (R$/peça)<input type="number" min="0" step="0.0001" value={profileForm.other_cost} onChange={e => setProfileForm(v => ({ ...v, other_cost: e.target.value }))}/></label>
          <label>Trabalho manual (minutos)<input type="number" min="0" step="0.1" value={profileForm.labor_minutes} onChange={e => setProfileForm(v => ({ ...v, labor_minutes: e.target.value }))}/></label>
          <label>Mão de obra (R$/hora)<input type="number" min="0" step="0.01" value={profileForm.labor_hour_cost} onChange={e => setProfileForm(v => ({ ...v, labor_hour_cost: e.target.value }))}/></label>
          {selectedDetails && <div className="resultado-cost-preview full"><small>Dados do cadastro do produto</small><strong>{selectedDetails.filament_weight_g || 0} g · {Number(selectedDetails.print_time_hours || 0) + Number(selectedDetails.print_time_minutes || 0) / 60} h de impressão</strong></div>}
          {estimate != null && <div className="resultado-cost-preview full"><small>Estimativa local por peça (o banco confirma o custo ao salvar)</small><strong>{money(estimate)}</strong></div>}
          <label className="full">Observações<input value={profileForm.notes} onChange={e => setProfileForm(v => ({ ...v, notes: e.target.value }))} placeholder="Ex.: perfil de qualidade, bico ou acabamento"/></label>
          <button className="button button-primary" disabled={busy || !printers.length || !filaments.length}><Save size={16}/> {editingProfileId ? 'Salvar edição da ficha' : 'Salvar ficha de produção'}</button>
          {editingProfileId && <button className="button button-outline" type="button" disabled={busy} onClick={() => { setEditingProfileId(null); setProfileForm(current => ({ ...blankProfile(), printer_id: current.printer_id, filament_type_id: current.filament_type_id })); }}><X size={16}/> Cancelar edição</button>}
        </form>
        <div className="resultado-cost-preview full" style={{ marginTop: 14 }}>
          <small>Automatização: considera somente produtos ainda não cadastrados na impressora selecionada. {bulkCandidates.length} produto(s) com peso/tempo estão pendentes; {bulkIgnored} sem peso/tempo serão ignorados. Produtos já vinculados a esta máquina não entram novamente.</small>
          <button className="button button-outline" type="button" disabled={busy || loading || !printers.some(item => item.active) || !filaments.length} onClick={() => void applyDefaultProfiles()}><Sparkles size={16}/> Aplicar padrão aos produtos sem ficha ({bulkCandidates.length})</button>
        </div>
        {!printers.length && <div className="empty-state">Cadastre uma impressora acima para configurar os custos automáticos.</div>}
        {!filaments.length && <div className="empty-state">Cadastre um filamento na Calculadora de custo 3D antes de montar a ficha.</div>}
      </section>
      <section className="resultado-panel">
        <div className="resultado-panel-heading"><div><span className="eyebrow">HISTÓRICO DE CONFIGURAÇÕES</span><h2>Perfis de <em>produção.</em></h2><p>Alterações futuras criam uma nova vigência e não reescrevem os custos das vendas antigas.</p></div></div>
        {profiles.length ? <div className="resultado-cost-list">{profiles.map(profile => <article key={profile.id}><div><strong>{profile.products?.name || 'Produto'} · {profile.printers?.name || 'Impressora'}</strong><small>{profile.filament_types?.name || 'Filamento'} · Vigente desde {new Date(profile.effective_from + 'T12:00:00').toLocaleDateString('pt-BR')} · Desperdício {profile.waste_percent}% · {profile.is_default ? 'Padrão' : 'Alternativa'}</small></div><div className="resultado-row-actions"><button type="button" className="button button-outline" disabled={busy} onClick={() => editProfile(profile)}><Pencil size={14}/> Editar</button><button type="button" className="admin-delete-button" aria-label="Remover perfil de produção" title="Remover perfil" disabled={busy} onClick={() => void removeProfile(profile)}><Trash2 size={15}/></button></div></article>)}</div> : <div className="empty-state">Nenhuma ficha automática cadastrada.</div>}
      </section>
      <section className="resultado-panel">
        <div className="resultado-panel-heading"><div><span className="eyebrow">PRÓXIMO PASSO</span><h2>Dados completos do <em>produto.</em></h2><p>Para calcular corretamente, mantenha o peso e o tempo de impressão atualizados em cada produto e o preço real de cada bobina no cadastro de filamentos.</p></div></div>
        <button className="button button-outline" type="button" onClick={() => navigate('/adm/orcamento-3d')}><Cpu size={16}/> Abrir calculadora de custo 3D</button>
      </section>
    </main>
  </>;
}
