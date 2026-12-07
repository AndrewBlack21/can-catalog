import { useEffect, useMemo, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { ArrowLeft, ClipboardList, PackageCheck, Plus, RefreshCw, XCircle } from 'lucide-react';
import Header from '../../components/Header.jsx';
import { supabase } from '../../lib/supabase.js';
import { money } from '../../lib/resultado.ts';
import '../../styles/resultado.css';

const today = () => {
  const date = new Date();
  date.setMinutes(date.getMinutes() - date.getTimezoneOffset());
  return date.toISOString().slice(0, 10);
};
const detailsOf = product => Array.isArray(product?.product_print_details) ? product.product_print_details[0] || null : product?.product_print_details || null;
const blankForm = () => ({ product_id: '', profile_id: '', quantity: '1', produced_at: today(), notes: '' });
const dateLabel = value => value ? new Date(value + 'T12:00:00').toLocaleDateString('pt-BR') : '—';
const printerLabel = printer => [printer?.brand, printer?.model || printer?.name].filter(Boolean).join(' · ');

export default function ProductionBatchesPage() {
  const [products, setProducts] = useState([]);
  const [profiles, setProfiles] = useState([]);
  const [batches, setBatches] = useState([]);
  const [estimate, setEstimate] = useState(null);
  const [estimateLoading, setEstimateLoading] = useState(false);
  const [form, setForm] = useState(blankForm);
  const [busy, setBusy] = useState(false);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  const navigate = useNavigate();

  async function loadData() {
    setLoading(true);
    setError('');
    const [productResult, profileResult, batchResult] = await Promise.all([
      supabase.from('products').select('id,name,product_print_details(filament_weight_g,print_time_hours,print_time_minutes)').order('name'),
      supabase.from('product_production_profiles').select('*,printers(id,name,brand,model,power_watts,kwh_price,machine_hour_cost,active),filament_types(id,name,material,spool_weight_g,spool_price,active)').eq('active', true).order('effective_from', { ascending: false }),
      supabase.from('production_batches').select('*').order('produced_at', { ascending: false }).order('created_at', { ascending: false }).limit(300),
    ]);
    const failed = [productResult, profileResult, batchResult].find(result => result.error);
    if (failed) {
      setError('Não foi possível carregar a produção. Confira se a estrutura de lotes está aplicada no Supabase Preview. ' + failed.error.message);
    } else {
      setProducts(productResult.data || []);
      setProfiles(profileResult.data || []);
      setBatches(batchResult.data || []);
    }
    setLoading(false);
  }

  useEffect(() => { void loadData(); }, []);

  const selectedProduct = products.find(product => product.id === form.product_id);
  const selectedDetails = detailsOf(selectedProduct);
  const productProfiles = profiles.filter(profile => profile.product_id === form.product_id && profile.effective_from <= form.produced_at && profile.printers?.active !== false && profile.filament_types?.active !== false);
  const selectedProfile = productProfiles.find(profile => profile.id === form.profile_id) || null;
  useEffect(() => {
    let cancelled = false;
    setEstimate(null);
    if (!selectedProduct || !selectedProfile || !form.produced_at) return;
    setEstimateLoading(true);
    supabase.rpc('calc_product_unit_cost_details', {
      p_product_id: selectedProduct.id,
      p_effective_date: form.produced_at,
      p_profile_id: selectedProfile.id,
    }).then(({ data, error: rpcError }) => {
      if (cancelled) return;
      if (rpcError) {
        setError('Não foi possível calcular o custo no banco: ' + rpcError.message);
        setEstimate(null);
      } else if (data) {
        const costs = data.costs || {};
        setEstimate({
          unitCost: Number(data.unit_cost),
          gramsWithWaste: Number(data.filament_weight_g),
          printMinutes: Number(data.print_time_minutes),
          wastePercent: Number(data.waste_percent || 0),
          costs: {
            filament: Number(costs.filament || 0), energy: Number(costs.energy || 0),
            machine: Number(costs.machine || 0), labor: Number(costs.labor || 0),
            packaging: Number(costs.packaging || 0), glue: Number(costs.glue || 0),
            other: Number(costs.other || 0),
          },
        });
      } else {
        setError('Não há custo válido para esta ficha e data de produção.');
      }
      setEstimateLoading(false);
    });
    return () => { cancelled = true; };
  }, [selectedProduct?.id, selectedProfile?.id, form.produced_at]);

  const quantity = Math.max(0, Number(form.quantity) || 0);
  const totalEstimate = estimate && quantity > 0 ? estimate.unitCost * quantity : null;
  const activeBatches = batches.filter(batch => batch.status === 'completed');
  const totalProduced = activeBatches.reduce((sum, batch) => sum + Number(batch.quantity || 0), 0);
  const totalProducedCost = activeBatches.reduce((sum, batch) => sum + Number(batch.total_cost || 0), 0);

  function changeProduct(productId) {
    const firstProfile = profiles.find(profile => profile.product_id === productId && profile.active && profile.effective_from <= form.produced_at && profile.printers?.active !== false && profile.filament_types?.active !== false);
    setForm(current => ({ ...current, product_id: productId, profile_id: firstProfile?.id || '' }));
  }

  async function saveBatch(event) {
    event.preventDefault();
    setError('');
    setNotice('');
    if (!selectedProduct || !selectedProfile || !estimate) {
      setError('Este produto precisa ter peso, tempo de impressão e uma ficha automática completa para a impressora selecionada.');
      return;
    }
    if (!Number.isInteger(quantity) || quantity < 1 || !form.produced_at) {
      setError('Informe uma quantidade inteira maior que zero e a data da produção.');
      return;
    }

    setBusy(true);
    const { data: authData } = await supabase.auth.getUser();
    if (!authData?.user?.id) {
      setError('Sua sessão expirou. Entre novamente no painel.');
      setBusy(false);
      return;
    }

    const payload = {
      product_id: selectedProduct.id,
      printer_id: selectedProfile.printer_id,
      profile_id: selectedProfile.id,
      produced_at: form.produced_at,
      quantity,
      notes: form.notes.trim() || null,
      created_by: authData.user.id,
    };

    const { error: insertError } = await supabase.from('production_batches').insert(payload);
    if (insertError) setError('Não foi possível registrar o lote: ' + insertError.message);
    else {
      setForm(blankForm());
      await loadData();
      setNotice('Lote de produção registrado. O custo ficou salvo como histórico e não foi lançado novamente como despesa.');
    }
    setBusy(false);
  }

  async function cancelBatch(batch) {
    if (!window.confirm('Cancelar o lote de ' + batch.quantity + ' unidade(s) de "' + batch.product_name + '"? O registro será preservado no histórico, mas deixará de compor os totais de produção.')) return;
    setBusy(true);
    setError('');
    setNotice('');
    const { error: updateError } = await supabase.from('production_batches').update({ status: 'cancelled', updated_at: new Date().toISOString() }).eq('id', batch.id);
    if (updateError) setError('Não foi possível cancelar o lote: ' + updateError.message);
    else {
      await loadData();
      setNotice('Lote cancelado. O histórico foi preservado.');
    }
    setBusy(false);
  }

  return <>
    <Header admin/>
    <main className="admin-main resultado-main">
      <div className="admin-title-row resultado-heading">
        <div>
          <button className="sales-back" type="button" onClick={() => navigate('/adm/resultado')}><ArrowLeft size={15}/> Resultado da CAN</button>
          <span className="eyebrow"><PackageCheck size={14}/> CONTROLE DE PRODUÇÃO</span>
          <h1>Registrar<br/><em>produção.</em></h1>
          <p>Registre cada lote usando a ficha técnica e os custos configurados para a máquina escolhida.</p>
        </div>
        <div className="admin-title-actions">
          <button className="button button-outline" type="button" onClick={() => void loadData()} disabled={loading || busy}><RefreshCw size={15}/> Atualizar</button>
          <button className="button button-outline" type="button" onClick={() => navigate('/adm/producao')}><ClipboardList size={15}/> Configurar fichas</button>
        </div>
      </div>

      {error && <div className="resultado-alert error" role="alert">{error}</div>}
      {notice && <div className="resultado-alert success" role="status">{notice}</div>}

      <section className="resultado-metrics">
        <article className="resultado-metric"><span className="resultado-metric-icon"><PackageCheck size={18}/></span><small>Unidades produzidas</small><strong>{totalProduced}</strong><em>Lotes concluídos</em></article>
        <article className="resultado-metric"><span className="resultado-metric-icon"><ClipboardList size={18}/></span><small>Custo dos lotes</small><strong>{money(totalProducedCost)}</strong><em>Valor histórico de produção</em></article>
        <article className="resultado-metric"><span className="resultado-metric-icon"><Plus size={18}/></span><small>Lotes registrados</small><strong>{activeBatches.length}</strong><em>Registros ativos</em></article>
      </section>

      <section className="resultado-panel">
        <div className="resultado-panel-heading">
          <div><span className="eyebrow">NOVO LOTE</span><h2>Dados da <em>produção.</em></h2><p>Selecione o produto. O sistema carrega a ficha técnica e calcula o custo por unidade e do lote antes de salvar.</p></div>
        </div>
        <form className="resultado-form" onSubmit={saveBatch}>
          <label className="full">Produto
            <select required value={form.product_id} onChange={event => changeProduct(event.target.value)}>
              <option value="">Selecione o produto</option>
              {products.map(product => <option key={product.id} value={product.id}>{product.name}</option>)}
            </select>
          </label>
          <label className="full">Impressora e ficha de produção
            <select required value={form.profile_id} onChange={event => setForm(current => ({ ...current, profile_id: event.target.value }))} disabled={!productProfiles.length}>
              <option value="">Selecione a combinação produto + impressora</option>
              {productProfiles.map(profile => <option key={profile.id} value={profile.id}>{printerLabel(profile.printers)} · {profile.filament_types?.name || 'Filamento'} · desde {dateLabel(profile.effective_from)}</option>)}
            </select>
          </label>
          {selectedProduct && !productProfiles.length && <div className="resultado-alert error full">Este produto ainda não tem ficha automática ativa. Configure a ficha em “Configurar fichas” antes de registrar a produção.</div>}
          {selectedDetails && <div className="resultado-cost-preview full"><small>Ficha técnica do produto</small><strong>{Number(selectedDetails.filament_weight_g || 0).toLocaleString('pt-BR')} g · {Number(selectedDetails.print_time_hours || 0)}h {Number(selectedDetails.print_time_minutes || 0)}min por unidade</strong></div>}
          <label>Quantidade produzida
            <input type="number" min="1" step="1" required value={form.quantity} onChange={event => setForm(current => ({ ...current, quantity: event.target.value }))}/>
          </label>
          <label>Data da produção
            <input type="date" required value={form.produced_at} onChange={event => setForm(current => ({ ...current, produced_at: event.target.value }))}/>
          </label>
          {estimate && <>
            <div className="resultado-cost-preview"><small>Custo estimado por unidade</small><strong>{money(estimate.unitCost)}</strong><small>{estimate.gramsWithWaste.toLocaleString('pt-BR', { maximumFractionDigits: 2 })} g com desperdício · {estimate.printMinutes.toLocaleString('pt-BR', { maximumFractionDigits: 1 })} min</small></div>
            <div className="resultado-cost-preview"><small>Custo estimado do lote ({quantity} un.)</small><strong>{totalEstimate == null ? '—' : money(totalEstimate)}</strong><small>Composição calculada a partir da ficha vigente selecionada</small></div>
          </>}
          {estimateLoading && <div className="resultado-cost-preview full"><small>Calculando custo no banco...</small></div>}{selectedProfile && !estimate && !estimateLoading && <div className="resultado-alert error full">Não foi possível calcular. Confira peso, tempo, peso da bobina e preço do filamento.</div>}
          <label className="full">Observações
            <input value={form.notes} onChange={event => setForm(current => ({ ...current, notes: event.target.value }))} placeholder="Ex.: lote para reposição, pedido do cliente..."/>
          </label>
          <button className="button button-primary" type="submit" disabled={busy || estimateLoading || !estimate || !Number.isInteger(quantity) || quantity < 1}><Plus size={16}/> Registrar lote de produção</button>
        </form>
      </section>

      <section className="resultado-panel">
        <div className="resultado-panel-heading">
          <div><span className="eyebrow">HISTÓRICO DE LOTES</span><h2>Produção <em>registrada.</em></h2><p>Os custos são snapshots: mudanças futuras na ficha não alteram os lotes já registrados. Cancelar preserva o registro para auditoria.</p></div>
        </div>
        {loading ? <div className="empty-state">Carregando histórico...</div> : batches.length ? <div className="resultado-cost-list">
          {batches.map(batch => <article key={batch.id} className={batch.status === 'cancelled' ? 'production-batch-cancelled' : ''}>
            <div><strong>{batch.product_name} · {batch.quantity} un.</strong><small>{dateLabel(batch.produced_at)} · {batch.printer_name} · {batch.filament_name}</small><small>{money(batch.unit_cost)} por unidade · Total {money(batch.total_cost)} · {batch.status === 'cancelled' ? 'Cancelado' : 'Concluído'}</small>{batch.notes && <small>{batch.notes}</small>}</div>
            {batch.status === 'completed' && <button type="button" className="admin-delete-button" title="Cancelar lote" aria-label="Cancelar lote" disabled={busy} onClick={() => void cancelBatch(batch)}><XCircle size={16}/></button>}
          </article>)}
        </div> : <div className="empty-state">Nenhum lote registrado ainda.</div>}
      </section>
      <p className="resultado-footnote">Importante: registrar produção documenta o custo e o volume fabricado. O lucro financeiro continua reconhecendo o custo no momento da venda, evitando descontar o mesmo material duas vezes.</p>
    </main>
  </>;
}
