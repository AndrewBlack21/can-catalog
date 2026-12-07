import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useNavigate, useSearchParams } from 'react-router-dom';
import { ArrowLeft, BarChart3, Boxes, CalendarDays, CircleAlert, CircleDollarSign, Coins, Package, Pencil, Plus, Printer, PackagePlus, RefreshCw, Save, TrendingDown, TrendingUp, Wallet, X } from 'lucide-react';
import Header from '../../components/Header.jsx';
import { supabase } from '../../lib/supabase.js';
import { analyzeProduct, calculateFinancialSummary, compareFinancialPeriods, getEffectiveCost, getResultStatus, groupFinancialDataByMonth, money, monthKey, shiftMonth, summarizeSixMonthPeriod } from '../../lib/resultado.ts';
import { calculateProductionUnitCost } from '../../lib/production.js';
import '../../styles/resultado.css';

const today = () => {
  const d = new Date(); d.setMinutes(d.getMinutes() - d.getTimezoneOffset()); return d.toISOString().slice(0, 10);
};
const currentMonth = () => today().slice(0, 7);
const blankCost = () => ({ product_id: '', effective_from: currentMonth() + '-01', filament_cost: '', packaging_cost: '', glue_cost: '', energy_cost: '', other_cost: '', notes: '' });
const blankExpense = () => ({ title: '', category: 'other', supplier: '', purchase_date: today(), total_amount: '', payment_method: 'pix', installments_count: '1', installments_paid: '1', expense_type: 'operational', description: '' });
const dateLabel = value => value ? new Date(value + 'T12:00:00').toLocaleDateString('pt-BR') : '—';

function Metric({ icon: Icon, label, value, detail }) {
  return <article className="resultado-metric"><span className="resultado-metric-icon"><Icon size={18}/></span><small>{label}</small><strong>{value}</strong>{detail && <em>{detail}</em>}</article>;
}

const percentLabel = value => value == null ? '—' : value.toFixed(1).replace('.', ',') + '%';

// Selo claro de empresa positiva/negativa a partir do lucro líquido.
function ResultBanner({ title, summary }) {
  const result = getResultStatus(summary.netProfit);
  const Icon = result.status === 'negative' ? TrendingDown : TrendingUp;
  return <section className={'resultado-result-banner ' + result.status} aria-label={title}>
    <div><span className={'resultado-badge ' + result.status}><Icon size={13}/> {result.label}</span>
      <small>{title} · resultado com custos históricos/confirmados, taxas, frete e despesas; estimativas ficam separadas</small></div>
    <div><strong>{money(summary.netProfit)}</strong><small>Margem líquida {percentLabel(summary.margin)} sobre {money(summary.revenue)} de faturamento</small></div>
  </section>;
}



const shortMonthLabel = value => {
  if (!value) return '—';
  const [year, month] = value.split('-').map(Number);
  return `${['jan','fev','mar','abr','mai','jun','jul','ago','set','out','nov','dez'][month - 1]}/${year}`;
};
const formatPeriod = (start, end) => `${shortMonthLabel(start)} a ${shortMonthLabel(end)}`;
const signedPercent = value => (value > 0 ? '+' : '') + Number(value || 0).toFixed(1).replace('.', ',') + '%';

function GrowthMetric({ label, indicator, formatValue = money, suffix = '' }) {
  const Icon = indicator.direction === 'positive' ? TrendingUp : indicator.direction === 'negative' ? TrendingDown : null;
  const variation = indicator.unit === 'pp'
    ? `${indicator.absolute > 0 ? '+' : ''}${indicator.absolute.toFixed(1).replace('.', ',')} p.p.`
    : formatValue(indicator.absolute);
  return <article className="resultado-growth-metric">
    <small>{label}</small>
    <strong>{formatValue(indicator.current)}{suffix}</strong>
    <span className="resultado-growth-compare">Anterior: {formatValue(indicator.previous)}{suffix}</span>
    <span className={'resultado-growth-change ' + indicator.direction}>
      {Icon && <Icon size={14}/>}
      {indicator.hasBase ? `${variation} · ${signedPercent(indicator.percentage)}` : indicator.isNew ? 'Novo · sem base de comparação' : 'Sem variação'}
    </span>
  </article>;
}

export default function ResultadoPage() {
  const [products, setProducts] = useState([]);
  const [costs, setCosts] = useState([]);
  const [sales, setSales] = useState([]);
  const [expenses, setExpenses] = useState([]);
  const [batches, setBatches] = useState([]);
  const [productionProfiles, setProductionProfiles] = useState([]);
  const [printers, setPrinters] = useState([]);
  const [filaments, setFilaments] = useState([]);
  const [costForm, setCostForm] = useState(blankCost);
  const [editingCostId, setEditingCostId] = useState(null);
  const [expenseForm, setExpenseForm] = useState(blankExpense);
  const [month, setMonth] = useState(currentMonth);
  const [searchParams, setSearchParams] = useSearchParams();
  const requestedTab = searchParams.get('aba');
  const validTabs = ['overview', 'costs', 'analysis', 'expenses', 'sales'];
  const tab = validTabs.includes(requestedTab) ? requestedTab : 'overview';
  const validOverviewTabs = ['summary', 'production', 'growth', 'recovery', 'best_sellers', 'accumulated'];
  const requestedOverviewTab = searchParams.get('visao');
  const overviewTab = validOverviewTabs.includes(requestedOverviewTab) ? requestedOverviewTab : 'summary';
  function setTab(nextTab) {
    setSearchParams(nextTab === 'overview' ? {} : { aba: nextTab });
  }
  function setOverviewTab(nextTab) {
    setSearchParams(nextTab === 'summary' ? {} : { visao: nextTab });
  }
  const loadedResources = useRef(new Set());
  const loadRequestId = useRef(0);
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  const navigate = useNavigate();

  const loadData = useCallback(async (targetTab = tab, force = false) => {
    const requestId = ++loadRequestId.current;
    const resourcesByTab = {
      overview: ({ summary: ['sales', 'expenses'], production: ['batches'], growth: ['sales', 'expenses'], recovery: ['sales', 'expenses'], best_sellers: ['sales'], accumulated: ['sales', 'expenses'] })[overviewTab] || ['sales', 'expenses'],
      costs: ['products', 'costs'],
      analysis: ['products', 'costs', 'sales', 'profiles', 'printers', 'filaments'],
      expenses: ['expenses'],
      sales: ['sales']
    };
    const resources = resourcesByTab[targetTab] || resourcesByTab.overview;

    if (force) resources.forEach(resource => loadedResources.current.delete(resource));
    const missing = resources.filter(resource => !loadedResources.current.has(resource));
    if (!missing.length) {
      setError('');
      setLoading(false);
      return;
    }

    const queries = {
      products: () => supabase.from('products').select('id,name,price,product_print_details(filament_weight_g,print_time_hours,print_time_minutes)').order('name').limit(300),
      costs: () => supabase.from('product_cost_versions').select('id,product_id,effective_from,filament_cost,packaging_cost,glue_cost,energy_cost,other_cost,notes,unit_cost').order('effective_from', { ascending: false }),
      sales: () => supabase.from('sales').select('id,sold_at,total_amount,fee_amount,shipping_cost,sale_items(id,product_id,product_name,quantity,unit_price,line_total,unit_cost_snapshot,unit_cost_source)').order('sold_at', { ascending: false }).limit(1500),
      expenses: () => supabase.from('can_expenses').select('id,title,category,purchase_date,total_amount,payment_method,installments_count,installments_paid,expense_type').order('purchase_date', { ascending: false }).limit(1500),
      batches: () => supabase.from('production_batches').select('id,produced_at,quantity,total_cost,status').order('produced_at', { ascending: false }).limit(1500),
      profiles: () => supabase.from('product_production_profiles').select('product_id,active,is_default,effective_from,printer_id,filament_type_id,waste_percent,labor_minutes,labor_hour_cost,packaging_cost,glue_cost,other_cost').order('effective_from', { ascending: false }),
      printers: () => supabase.from('printers').select('id,power_watts,kwh_price,machine_hour_cost'),
      filaments: () => supabase.from('filament_types').select('id,spool_weight_g,spool_price')
    };

    setLoading(true);
    setError('');
    try {
      const results = await Promise.all(missing.map(resource => queries[resource]()));
      let requiredError = null;

      results.forEach((result, index) => {
        const resource = missing[index];
        if (result.error) {
          if (['profiles', 'printers', 'filaments'].includes(resource)) {
            if (resource === 'profiles') setProductionProfiles([]);
            if (resource === 'printers') setPrinters([]);
            if (resource === 'filaments') setFilaments([]);
            return;
          }
          requiredError = requiredError || result.error;
          return;
        }

        if (resource === 'products') setProducts(result.data || []);
        if (resource === 'costs') setCosts(result.data || []);
        if (resource === 'sales') setSales(result.data || []);
        if (resource === 'expenses') setExpenses(result.data || []);
        if (resource === 'batches') setBatches(result.data || []);
        if (resource === 'profiles') setProductionProfiles(result.data || []);
        if (resource === 'printers') setPrinters(result.data || []);
        if (resource === 'filaments') setFilaments(result.data || []);
        loadedResources.current.add(resource);
      });

      if (requiredError) throw requiredError;
    } catch (loadError) {
      if (requestId === loadRequestId.current) {
        setError('Não foi possível carregar os dados financeiros. ' + (loadError?.message || 'Tente novamente.'));
      }
    } finally {
      if (requestId === loadRequestId.current) setLoading(false);
    }
  }, [tab, overviewTab]);

  useEffect(() => { void loadData(tab); }, [loadData, tab, overviewTab]);

  const monthSales = useMemo(() => sales.filter(sale => monthKey(sale.sold_at) === month), [sales, month]);
  const monthItems = useMemo(() => monthSales.flatMap(sale => sale.sale_items || []), [monthSales]);
  const monthBatches = useMemo(() => batches.filter(batch => batch.status === 'completed' && monthKey(batch.produced_at) === month), [batches, month]);
  const monthProducedUnits = monthBatches.reduce((sum, batch) => sum + Number(batch.quantity || 0), 0);
  const monthProducedCost = monthBatches.reduce((sum, batch) => sum + Number(batch.total_cost || 0), 0);
  const monthSummary = useMemo(() => calculateFinancialSummary({ sales: monthSales, items: monthItems, expenses: expenses.filter(item => monthKey(item.purchase_date) === month) }), [monthSales, monthItems, expenses, month]);
  const allItems = useMemo(() => sales.flatMap(sale => sale.sale_items || []), [sales]);
  const totalSummary = useMemo(() => calculateFinancialSummary({ sales, items: allItems, expenses }), [sales, allItems, expenses]);
  const monthlyFinancialData = useMemo(() => groupFinancialDataByMonth({
    sales, expenses, startMonth: shiftMonth(month, -11), endMonth: month
  }), [sales, expenses, month]);
  const currentSixMonthSummary = useMemo(() => summarizeSixMonthPeriod(monthlyFinancialData, month), [monthlyFinancialData, month]);
  const previousSixMonthSummary = useMemo(() => summarizeSixMonthPeriod(
    groupFinancialDataByMonth({ sales, expenses, startMonth: shiftMonth(month, -11), endMonth: shiftMonth(month, -6) }),
    shiftMonth(month, -6)
  ), [sales, expenses, month]);
  const sixMonthComparison = useMemo(() => compareFinancialPeriods(currentSixMonthSummary, previousSixMonthSummary), [currentSixMonthSummary, previousSixMonthSummary]);

  const productPerformance = useMemo(() => {
    const map = new Map();
    monthItems.forEach(item => {
      const key = item.product_id || item.product_name;
      const row = map.get(key) || { name: item.product_name || 'Produto', quantity: 0, revenue: 0, cost: 0, hasMissingCost: false };
      row.quantity += Number(item.quantity || 0);
      row.revenue += Number(item.line_total || 0);
      if (item.unit_cost_snapshot == null) row.hasMissingCost = true;
      else row.cost += Number(item.quantity || 0) * Number(item.unit_cost_snapshot);
      map.set(key, row);
    });
    return [...map.values()].map(row => ({ ...row, profit: row.revenue - row.cost })).sort((a, b) => b.revenue - a.revenue);
  }, [monthItems]);
  // Mesma precedência do banco (calc_product_unit_cost): ficha automática
  // padrão vigente primeiro; ficha manual só como reserva.
  const resolveUnitCost = useCallback(product => {
    const profile = productionProfiles
      .filter(item => item.product_id === product.id && item.active !== false && item.is_default && item.effective_from <= today())
      .sort((a, b) => String(b.effective_from).localeCompare(String(a.effective_from)))[0];
    if (profile) {
      const details = Array.isArray(product.product_print_details) ? product.product_print_details[0] : product.product_print_details;
      const automatic = calculateProductionUnitCost({
        details,
        profile,
        printer: printers.find(item => item.id === profile.printer_id),
        filament: filaments.find(item => item.id === profile.filament_type_id)
      });
      if (automatic) return { unitCost: automatic.unitCost, source: 'automático (impressora + filamento)' };
    }
    const manual = getEffectiveCost(costs, product.id, today());
    return manual ? { unitCost: manual.unit_cost, source: 'manual' } : { unitCost: null, source: null };
  }, [productionProfiles, printers, filaments, costs]);

  const investmentExpenses = expenses.filter(item => item.expense_type === 'investment');
  const operationalExpenses = expenses.filter(item => item.expense_type !== 'investment');

  async function saveCost(event) {
    event.preventDefault(); setError(''); setNotice('');
    if (!costForm.product_id) { setError('Selecione um produto.'); return; }
    const values = ['filament_cost', 'packaging_cost', 'glue_cost', 'energy_cost', 'other_cost'].map(key => Number(costForm[key] || 0));
    if (values.some(value => !Number.isFinite(value) || value < 0) || !values.some(value => value > 0)) {
      setError('Informe pelo menos um componente de custo válido.'); return;
    }
    const effective = costForm.effective_from;
    if (!effective) { setError('Informe a data de início da vigência.'); return; }
    setBusy(true);
    const payload = {
      product_id: costForm.product_id, effective_from: effective,
      filament_cost: values[0], packaging_cost: values[1], glue_cost: values[2],
      energy_cost: values[3], other_cost: values[4], notes: costForm.notes.trim() || null
    };
    const { error: saveError } = await supabase.from('product_cost_versions').upsert(payload, { onConflict: 'product_id,effective_from' });
    if (saveError) setError('Não foi possível salvar o custo. ' + saveError.message);
    else { const wasEditing = Boolean(editingCostId); setCostForm(blankCost()); setEditingCostId(null); loadedResources.current.delete('costs'); await loadData('costs'); setNotice(wasEditing ? 'Ficha de custo atualizada. Vendas antigas mantêm o custo histórico já gravado.' : 'Ficha de custo salva. O preço de venda não foi alterado.'); }
    setBusy(false);
  }

  // Editar preenche o formulário: salvar na mesma vigência corrige aquela
  // ficha; trocar a vigência cria uma nova e preserva o histórico anterior.
  function editCost(cost) {
    setEditingCostId(cost.id); setError(''); setNotice('');
    setCostForm({
      product_id: cost.product_id, effective_from: String(cost.effective_from).slice(0, 10),
      filament_cost: String(cost.filament_cost ?? ''), packaging_cost: String(cost.packaging_cost ?? ''),
      glue_cost: String(cost.glue_cost ?? ''), energy_cost: String(cost.energy_cost ?? ''),
      other_cost: String(cost.other_cost ?? ''), notes: cost.notes || ''
    });
    window.scrollTo({ top: 0, behavior: 'smooth' });
  }

  async function saveExpense(event) {
    event.preventDefault(); setError(''); setNotice('');
    const amount = Number(expenseForm.total_amount);
    const count = Number(expenseForm.installments_count);
    const paid = Number(expenseForm.installments_paid);
    if (!expenseForm.title.trim() || !Number.isFinite(amount) || amount <= 0 || !Number.isInteger(count) || count < 1 || count > 48 || !Number.isInteger(paid) || paid < 0 || paid > count) {
      setError('Confira descrição, valor e parcelas.'); return;
    }
    if (expenseForm.payment_method !== 'credit' && (count !== 1 || paid !== 1)) {
      setError('Compras à vista devem ser registradas com 1 parcela paga.'); return;
    }
    setBusy(true);
    const { data: authData } = await supabase.auth.getUser();
    if (!authData?.user?.id) { setError('Sessão expirada. Entre novamente no painel.'); setBusy(false); return; }
    const { error: saveError } = await supabase.from('can_expenses').insert({
      ...expenseForm, title: expenseForm.title.trim(), supplier: expenseForm.supplier.trim() || null,
      total_amount: amount, installments_count: count, installments_paid: paid,
      description: expenseForm.description.trim() || null, created_by: authData.user.id
    });
    if (saveError) setError('Não foi possível registrar a despesa. ' + saveError.message);
    else { setExpenseForm(blankExpense()); loadedResources.current.delete('expenses'); await loadData('expenses'); setNotice('Despesa registrada.'); }
    setBusy(false);
  }

  async function updateSaleCost(sale, feeValue, shippingValue) {
    const fee = Number(feeValue), shipping = Number(shippingValue);
    if (!Number.isFinite(fee) || fee < 0 || !Number.isFinite(shipping) || shipping < 0) { setError('Informe valores válidos.'); return; }
    setBusy(true); setError(''); setNotice('');
    const { error: updateError } = await supabase.from('sales').update({ fee_amount: fee, shipping_cost: shipping }).eq('id', sale.id);
    if (updateError) setError('Não foi possível atualizar a venda: ' + updateError.message);
    else { loadedResources.current.delete('sales'); await loadData('sales'); setNotice('Taxa/frete atualizado para esta venda.'); }
    setBusy(false);
  }

  async function backfillCosts() {
    const missing = sales.flatMap(sale => (sale.sale_items || []).filter(item => item.unit_cost_snapshot == null).map(item => ({ ...item, soldAt: sale.sold_at })));
    if (!missing.length) { setNotice('Todas as vendas já possuem custo registrado.'); return; }
    const candidates = missing.map(item => {
      const product = products.find(entry => entry.id === item.product_id);
      const currentEstimate = product ? resolveUnitCost(product) : null;
      return { item, cost: currentEstimate?.unitCost == null ? null : { unit_cost: currentEstimate.unitCost } };
    }).filter(row => row.cost);
    if (!candidates.length) { setError('Cadastre uma ficha de produção atual para calcular os custos estimados pendentes.'); return; }
    if (!window.confirm('Preencher ' + candidates.length + ' item(ns) com uma estimativa baseada nas configurações atuais de produção? Esses valores serão marcados como estimados, não como custos históricos. O valor de venda não será alterado.')) return;
    setBusy(true); setError(''); setNotice('');
    let failed = false;
    for (const { item, cost } of candidates) {
      const { error: updateError } = await supabase.from('sale_items').update({
        unit_cost_snapshot: Number(cost.unit_cost), unit_cost_source: 'estimated',
        unit_cost_confirmed_at: null, unit_cost_confirmed_by: null
      }).eq('id', item.id);
      if (updateError) { setError('Falha ao preencher um item: ' + updateError.message); failed = true; break; }
    }
    loadedResources.current.delete('sales'); await loadData('sales'); setBusy(false);
    if (!failed) setNotice(candidates.length + ' item(ns) receberam custo estimado. Revise cada valor e confirme somente após validar o custo real.');
  }

  async function confirmItemCost(item, value) {
    const unitCost = Number(value);
    if (!Number.isFinite(unitCost) || unitCost < 0) { setError('Informe um custo unitário válido para confirmar.'); return; }
    setBusy(true); setError(''); setNotice('');
    const { data: authData } = await supabase.auth.getUser();
    if (!authData?.user?.id) { setError('Sessão expirada. Entre novamente no painel.'); setBusy(false); return; }
    const { error: updateError } = await supabase.from('sale_items').update({
      unit_cost_snapshot: unitCost, unit_cost_source: 'confirmed',
      unit_cost_confirmed_at: new Date().toISOString(), unit_cost_confirmed_by: authData.user.id
    }).eq('id', item.id);
    if (updateError) setError('Não foi possível confirmar o custo: ' + updateError.message);
    else { loadedResources.current.delete('sales'); await loadData('sales'); setNotice('Custo de ' + (item.product_name || 'item') + ' confirmado. O resultado financeiro foi atualizado.'); }
    setBusy(false);
  }

  return <>
    <Header admin/>
    <main className="admin-main resultado-main">
      <div className="admin-title-row resultado-heading">
        <div>
          <button className="sales-back" type="button" onClick={() => navigate('/adm/painel')}><ArrowLeft size={15}/> Painel administrativo</button>
          <span className="eyebrow"><BarChart3 size={14}/> GESTÃO FINANCEIRA</span>
          <h1>Resultado<br/><em>da CAN.</em></h1>
          <p>Acompanhe vendas, custo das peças, despesas, investimentos e saldo de caixa em um só lugar.</p>
        </div>
        <div className="admin-title-actions">
          <button className="button button-primary" type="button" onClick={() => navigate("/adm/producao/lotes")}><PackagePlus size={15}/> Registrar produção</button>
          <button className="button button-outline" type="button" onClick={() => navigate("/adm/producao")}><Printer size={15}/> Configurar produção</button>
          <button className="button button-outline" type="button" onClick={() => void loadData(tab, true)} disabled={loading || busy}><RefreshCw size={15}/> Atualizar</button>
        </div>
      </div>

      <nav className="resultado-tabs" aria-label="Seções do resultado financeiro">
        {[['overview','Visão geral'],['costs','Custos por produto'],['analysis','Análise por produto'],['expenses','Compras e investimentos'],['sales','Vendas e taxas']].map(([key,label]) =>
          <button type="button" key={key} className={tab === key ? 'active' : ''} onClick={() => setTab(key)}>{label}</button>
        )}
      </nav>

      {error && <div className="resultado-alert error" role="alert"><CircleAlert size={17}/>{error}</div>}
      {notice && <div className="resultado-alert success" role="status">{notice}</div>}
      {loading ? <div className="empty-state">Carregando dados financeiros...</div> : <>
        {tab === 'overview' && <>
          <nav className="resultado-subtabs" aria-label="Abas da visão geral">
            <button type="button" key="summary" className={overviewTab === 'summary' ? 'active' : ''} onClick={() => setOverviewTab('summary')}>Resumo do mês</button>
            <button type="button" key="production" className={overviewTab === 'production' ? 'active' : ''} onClick={() => setOverviewTab('production')}>Produção do mês</button>
            <button type="button" key="growth" className={overviewTab === 'growth' ? 'active' : ''} onClick={() => setOverviewTab('growth')}>Crescimento semestral</button>
            <button type="button" key="recovery" className={overviewTab === 'recovery' ? 'active' : ''} onClick={() => setOverviewTab('recovery')}>Recuperação de caixa</button>
            <button type="button" key="best_sellers" className={overviewTab === 'best_sellers' ? 'active' : ''} onClick={() => setOverviewTab('best_sellers')}>O que mais vende</button>
            <button type="button" key="accumulated" className={overviewTab === 'accumulated' ? 'active' : ''} onClick={() => setOverviewTab('accumulated')}>Visão acumulada</button>
          </nav>
          {overviewTab === 'summary' && <>
            <section className="resultado-period">
                        <div><span className="eyebrow">PERÍODO DE ANÁLISE</span><h2>Resumo <em>mensal</em></h2></div>
                        <label>Mês de referência<input type="month" value={month} onChange={event => setMonth(event.target.value)}/></label>
                      </section>
                      <section className="resultado-metrics">
                        <Metric icon={CircleDollarSign} label="Faturamento do mês" value={money(monthSummary.revenue)} detail={monthSales.length + ' pedido(s)'}/>
                        <Metric icon={Boxes} label="Custos históricos/confirmados" value={money(monthSummary.productionCost)} detail={monthSummary.estimatedCostItems + ' estimado(s) · ' + monthSummary.missingCostItems + ' pendente(s)'}/>
                        <Metric icon={TrendingUp} label="Resultado parcial registrado" value={money(monthSummary.netProfit)} detail={'Margem ' + monthSummary.margin.toFixed(1).replace('.', ',') + '% · sem estimativas'}/>
                        <Metric icon={Wallet} label="Caixa após pagamentos" value={money(monthSummary.cashBalance)} detail="Receita líquida menos valores pagos"/>
                      </section>
                      <ResultBanner title="Resultado do mês" summary={monthSummary}/>
          </>}
          {overviewTab === 'production' && <>
            <section className="resultado-panel">
                        <div className="resultado-panel-heading"><div><span className="eyebrow">CONTROLE DE FABRICAÇÃO</span><h2>Produção do <em>mês.</em></h2><p>Estes valores mostram o que foi fabricado e o custo histórico dos lotes. Não são somados novamente ao lucro: o custo entra no resultado quando a unidade é vendida.</p></div><button className="button button-outline" type="button" onClick={() => navigate("/adm/producao/lotes")}>Ver lotes e registrar</button></div>
                        <div className="resultado-investment-stats"><div><small>Unidades produzidas</small><strong>{monthProducedUnits}</strong></div><div><small>Custo dos lotes produzidos</small><strong>{money(monthProducedCost)}</strong></div><div><small>Lotes concluídos</small><strong>{monthBatches.length}</strong></div></div>
                      </section>
          </>}
          {overviewTab === 'growth' && <>
            <section className="resultado-panel resultado-growth-panel">
                        <div className="resultado-panel-heading">
                          <div><span className="eyebrow">EVOLUÇÃO DA EMPRESA</span><h2>Crescimento <em>semestral.</em></h2>
                            <p>Compare os seis meses selecionados com os seis meses imediatamente anteriores. Os custos estimados não entram no lucro líquido.</p>
                          </div>
                        </div>
                        <div className={'resultado-growth-highlight ' + (sixMonthComparison.revenue.direction === 'positive' ? 'positive' : sixMonthComparison.revenue.direction === 'negative' ? 'negative' : 'neutral')}>
                          {previousSixMonthSummary.revenue === 0
                            ? 'Sem base de comparação ainda: não houve faturamento no semestre anterior.'
                            : sixMonthComparison.revenue.direction === 'positive'
                              ? `Cresceu ${signedPercent(sixMonthComparison.revenue.percentage)} em faturamento contra o semestre anterior.`
                              : sixMonthComparison.revenue.direction === 'negative'
                                ? `Caiu ${Math.abs(sixMonthComparison.revenue.percentage).toFixed(1).replace('.', ',')}% em faturamento contra o semestre anterior.`
                                : 'O faturamento permaneceu igual ao semestre anterior.'}
                        </div>
                        <div className="resultado-growth-periods">
                          <span><small>Semestre atual</small><strong>{formatPeriod(currentSixMonthSummary.startMonth, currentSixMonthSummary.endMonth)}</strong></span>
                          <span><small>Semestre anterior</small><strong>{formatPeriod(previousSixMonthSummary.startMonth, previousSixMonthSummary.endMonth)}</strong></span>
                        </div>
                        <div className="resultado-growth-grid">
                          <GrowthMetric label="Faturamento" indicator={sixMonthComparison.revenue}/>
                          <GrowthMetric label="Pedidos" indicator={sixMonthComparison.orders} formatValue={value => Number(value).toLocaleString('pt-BR')}/>
                          <GrowthMetric label="Ticket médio" indicator={sixMonthComparison.averageTicket}/>
                          <GrowthMetric label="Unidades vendidas" indicator={sixMonthComparison.unitsSold} formatValue={value => Number(value).toLocaleString('pt-BR')}/>
                          <GrowthMetric label="Lucro líquido" indicator={sixMonthComparison.netProfit}/>
                          <GrowthMetric label="Margem líquida" indicator={sixMonthComparison.margin} formatValue={value => Number(value).toFixed(1).replace('.', ',') + '%'} />
                          <GrowthMetric label="Média mensal de faturamento" indicator={sixMonthComparison.averageMonthlyRevenue}/>
                        </div>
                        {(currentSixMonthSummary.estimatedCostItems + currentSixMonthSummary.missingCostItems + previousSixMonthSummary.estimatedCostItems + previousSixMonthSummary.missingCostItems) > 0 &&
                          <p className="resultado-growth-warning">Atenção: nos períodos comparados há {currentSixMonthSummary.estimatedCostItems + previousSixMonthSummary.estimatedCostItems} item(ns) com custo estimado e {currentSixMonthSummary.missingCostItems + previousSixMonthSummary.missingCostItems} sem custo registrado. Esses itens não entram no custo de produção nem no lucro principal.</p>}
                        <div className="resultado-growth-history">
                          <h3>Últimos 12 meses</h3>
                          <p>Faturamento, pedidos e lucro líquido mês a mês, incluindo meses sem movimentação.</p>
                          <div className="resultado-growth-table-wrap">
                            <table className="resultado-growth-table">
                              <thead><tr><th>Mês</th><th>Faturamento</th><th>Pedidos</th><th>Lucro líquido</th></tr></thead>
                              <tbody>{monthlyFinancialData.map(row => <tr key={row.month}>
                                <th scope="row">{shortMonthLabel(row.month)}</th>
                                <td>{money(row.summary.revenue)}</td>
                                <td>{row.orders}</td>
                                <td className={row.summary.netProfit < 0 ? 'negative' : row.summary.netProfit > 0 ? 'positive' : ''}>{money(row.summary.netProfit)}</td>
                              </tr>)}</tbody>
                            </table>
                          </div>
                        </div>
                      </section>
          </>}
          {overviewTab === 'recovery' && <>
            <section className="resultado-panel">
                        <div className="resultado-panel-heading"><div><span className="eyebrow">RETORNO DO INVESTIMENTO</span><h2>Recuperação do <em>caixa.</em></h2><p>A recuperação considera o resultado acumulado depois dos custos de produção, taxas, fretes e despesas operacionais. Equipamentos ficam classificados separadamente.</p></div><strong>{money(totalSummary.recovered)} <small>recuperados</small></strong></div>
                        <div className="resultado-progress"><span style={{ width: (totalSummary.investment ? Math.min(100, totalSummary.recovered / totalSummary.investment * 100) : 0) + '%' }}/></div>
                        <div className="resultado-investment-stats"><div><small>Total investido</small><strong>{money(totalSummary.investment)}</strong></div><div><small>Falta recuperar</small><strong>{money(totalSummary.remainingInvestment)}</strong></div><div><small>Lucro líquido acumulado*</small><strong>{money(totalSummary.netProfit)}</strong></div></div>
                        <p className="resultado-footnote">* Estimativa com base nos registros lançados. Compras de investimento não reduzem o lucro operacional, mas entram no controle de caixa e na recuperação do capital.</p>
                      </section>
          </>}
          {overviewTab === 'best_sellers' && <>
            <section className="resultado-panel">
                        <div className="resultado-panel-heading"><div><span className="eyebrow">DESEMPENHO POR PRODUTO</span><h2>O que mais <em>vende.</em></h2></div><button className="button button-outline" onClick={() => setTab('costs')}>Configurar custos</button></div>
                        {productPerformance.length ? <div className="resultado-product-list">{productPerformance.map(row => <article key={row.name}><div><strong>{row.name}</strong><small>{row.quantity} unidade(s) · receita {money(row.revenue)}</small></div><div className="resultado-product-profit"><strong>{row.hasMissingCost ? 'Custo pendente' : money(row.profit)}</strong><small>{row.hasMissingCost ? 'Cadastre o custo' : 'Lucro antes de taxas/frete'}</small></div></article>)}</div> : <div className="empty-state">Não há vendas registradas neste mês.</div>}
                      </section>
          </>}
          {overviewTab === 'accumulated' && <>
            <section className="resultado-panel">
                        <div className="resultado-panel-heading"><div><span className="eyebrow">HISTÓRICO</span><h2>Visão <em>acumulada.</em></h2></div><button className="button button-outline" onClick={backfillCosts} disabled={busy}>Estimar custos sem histórico</button></div>
                        <ResultBanner title="Resultado acumulado" summary={totalSummary}/>
                        <div className="resultado-investment-stats">
                          <div><small>Receita líquida</small><strong>{money(totalSummary.revenue - totalSummary.fees - totalSummary.shipping)}</strong></div>
                          <div><small>Resultado com custos registrados</small><strong>{money(totalSummary.netProfit)}</strong></div>
                          <div><small>Custos estimados (fora do resultado)</small><strong>{money(totalSummary.estimatedProductionCost)}</strong></div>
                          <div><small>Itens estimados</small><strong>{totalSummary.estimatedCostItems}</strong></div>
                          <div><small>Itens sem custo</small><strong>{totalSummary.missingCostItems}</strong></div>
                          <div><small>Margem dos custos registrados</small><strong>{percentLabel(totalSummary.margin)}</strong></div>
                        </div>
                        <p className="resultado-footnote">O resultado principal considera apenas custos históricos e confirmados. Custos estimados ficam separados até serem revisados; itens sem custo continuam pendentes e não são tratados como custo zero.</p>
                      </section>
          </>}
        </>}

        {tab === 'costs' && <>
          <section className="resultado-panel">
            <div className="resultado-panel-heading"><div><span className="eyebrow">FICHA DE CUSTO</span><h2>{editingCostId ? 'Editar custo de' : 'Quanto custa'} <em>produzir?</em></h2><p>O custo de cada produto é <strong>automático ou manual, nunca os dois</strong>. Automático: impressora + filamento em Configuração de Produção. Manual: esta ficha. Se o produto já tem ficha automática, não informe o filamento aqui de novo, isso duplicaria o custo. A vigência define a partir de quando este custo vale; editar com uma vigência nova preserva o histórico das vendas antigas.</p></div></div>
            <form className="resultado-form" onSubmit={saveCost}>
              <label className="full">Produto<select value={costForm.product_id} onChange={e => setCostForm(current => ({ ...current, product_id: e.target.value }))} required><option value="">Selecione um produto</option>{products.map(product => <option value={product.id} key={product.id}>{product.name}</option>)}</select></label>
              <label>Vigência a partir de<input type="month" value={costForm.effective_from.slice(0, 7)} onChange={e => setCostForm(current => ({ ...current, effective_from: e.target.value + '-01' }))} required/></label>
              <label>Filamento (R$)<input type="number" min="0" step="0.0001" value={costForm.filament_cost} onChange={e => setCostForm(current => ({ ...current, filament_cost: e.target.value }))} placeholder="0,00"/></label>
              <label>Embalagem (R$)<input type="number" min="0" step="0.0001" value={costForm.packaging_cost} onChange={e => setCostForm(current => ({ ...current, packaging_cost: e.target.value }))} placeholder="0,00"/></label>
              <label>Cola e consumíveis (R$)<input type="number" min="0" step="0.0001" value={costForm.glue_cost} onChange={e => setCostForm(current => ({ ...current, glue_cost: e.target.value }))} placeholder="0,00"/></label>
              <label>Energia (R$)<input type="number" min="0" step="0.0001" value={costForm.energy_cost} onChange={e => setCostForm(current => ({ ...current, energy_cost: e.target.value }))} placeholder="0,00"/></label>
              <label>Outros custos variáveis (R$)<input type="number" min="0" step="0.0001" value={costForm.other_cost} onChange={e => setCostForm(current => ({ ...current, other_cost: e.target.value }))} placeholder="0,00"/></label>
              <label className="full">Observações<input value={costForm.notes} onChange={e => setCostForm(current => ({ ...current, notes: e.target.value }))} placeholder="Ex.: embalagem reforçada, acabamento manual..."/></label>
              <div className="resultado-cost-preview"><small>Custo unitário calculado</small><strong>{money(['filament_cost','packaging_cost','glue_cost','energy_cost','other_cost'].reduce((sum,key) => sum + Number(costForm[key] || 0), 0))}</strong></div>
              <button className="button button-primary" type="submit" disabled={busy}><Save size={16}/> {editingCostId ? 'Salvar edição da ficha' : 'Salvar ficha de custo'}</button>
              {editingCostId && <button className="button button-outline" type="button" disabled={busy} onClick={() => { setEditingCostId(null); setCostForm(blankCost()); }}><X size={16}/> Cancelar edição</button>}
            </form>
          </section>
          <section className="resultado-panel">
            <div className="resultado-panel-heading"><div><span className="eyebrow">CUSTOS VIGENTES E HISTÓRICOS</span><h2>Fichas por <em>produto.</em></h2></div></div>
            {costs.length ? <div className="resultado-cost-list">{costs.map(cost => <article key={cost.id}><div><strong>{products.find(p => p.id === cost.product_id)?.name || 'Produto removido'}</strong><small>Vigente desde {dateLabel(cost.effective_from)}</small><small>Filamento {money(cost.filament_cost)} · Embalagem {money(cost.packaging_cost)} · Cola {money(cost.glue_cost)} · Energia {money(cost.energy_cost)} · Outros {money(cost.other_cost)}</small></div><div className="resultado-row-actions"><b>{money(cost.unit_cost)}</b><button type="button" className="button button-outline" disabled={busy} onClick={() => editCost(cost)}><Pencil size={14}/> Editar</button></div></article>)}</div> : <div className="empty-state">Nenhuma ficha de custo cadastrada.</div>}
          </section>
        </>}

        {tab === 'analysis' && <section className="resultado-panel">
          <div className="resultado-panel-heading"><div><span className="eyebrow">RENTABILIDADE</span><h2>Produção x <em>venda.</em></h2><p>Custo de produção unitário da ficha vigente ao lado do preço de tabela e do preço médio efetivamente vendido. O lucro por unidade e a margem usam o preço médio vendido; sem vendas, usam o preço de tabela e isso fica indicado. Produto sem custo fica sinalizado e não entra no cálculo de margem.</p></div></div>
          <div className="resultado-cost-list">{products.map(product => {
            const items = allItems.filter(item => item.product_id === product.id);
            const quantity = items.reduce((sum, item) => sum + Number(item.quantity || 0), 0);
            const soldRevenue = items.reduce((sum, item) => sum + Number(item.line_total ?? (Number(item.quantity || 0) * Number(item.unit_price || 0))), 0);
            const averageSoldPrice = quantity > 0 ? soldRevenue / quantity : null;
            const resolvedCost = resolveUnitCost(product);
            const analysis = analyzeProduct({ listPrice: product.price, averageSoldPrice, unitCost: resolvedCost.unitCost, quantity });
            return <article key={product.id}><div><strong>{product.name}</strong>
              <small>Custo de produção: {analysis.hasCost ? money(analysis.unitCost) + ' / un. (' + resolvedCost.source + ')' : 'não cadastrado'} · Preço de tabela: {money(product.price)} · Preço médio vendido: {averageSoldPrice === null ? 'sem vendas' : money(averageSoldPrice)} · {quantity} unidade(s) vendida(s)</small>
              <small>{analysis.unitProfit === null ? analysis.alert : 'Lucro por unidade (' + analysis.baseLabel + '): ' + money(analysis.unitProfit) + ' · Margem ' + percentLabel(analysis.margin) + ' · ' + analysis.alert}</small></div>
              <span className={'resultado-badge ' + analysis.status}>{analysis.status === 'negative' ? 'Negativo' : analysis.status === 'low' ? 'Margem baixa' : analysis.status === 'healthy' ? 'Saudável' : analysis.status === 'missing-cost' ? 'Sem custo' : 'Sem venda'}</span></article>;
          })}</div>
        </section>}
        {tab === 'expenses' && <>
          <section className="resultado-panel">
            <div className="resultado-panel-heading"><div><span className="eyebrow">COMPRAS E SAÍDAS</span><h2>Compras e <em>investimentos.</em></h2><p>Os registros desta área usam a mesma base da aba Gastos. Classifique equipamentos como investimento e materiais/consumo como despesa operacional para evitar duplicidade.</p></div><button type="button" className="button button-outline" onClick={() => navigate("/adm/gastos")}>Gerenciar todos os gastos</button></div>
            <form className="resultado-form" onSubmit={saveExpense}>
              <label className="full">Descrição<input value={expenseForm.title} onChange={e => setExpenseForm(current => ({ ...current, title: e.target.value }))} required placeholder="Ex.: Bambu Lab A1, bobina PLA, caixas..."/></label>
              <label>Tipo<select value={expenseForm.expense_type} onChange={e => setExpenseForm(current => ({ ...current, expense_type: e.target.value }))}><option value="operational">Despesa operacional</option><option value="investment">Investimento / equipamento</option></select></label>
              <label>Categoria<select value={expenseForm.category} onChange={e => setExpenseForm(current => ({ ...current, category: e.target.value }))}><option value="materials">Materiais</option><option value="printer_parts">Peças para impressora</option><option value="filament">Filamentos</option><option value="maintenance">Manutenção</option><option value="packaging">Embalagens</option><option value="tools">Ferramentas</option><option value="other">Outros</option></select></label>
              <label>Data da compra<input type="date" value={expenseForm.purchase_date} onChange={e => setExpenseForm(current => ({ ...current, purchase_date: e.target.value }))} required/></label>
              <label>Valor total (R$)<input type="number" min="0.01" step="0.01" value={expenseForm.total_amount} onChange={e => setExpenseForm(current => ({ ...current, total_amount: e.target.value }))} required/></label>
              <label>Forma de pagamento<select value={expenseForm.payment_method} onChange={e => setExpenseForm(current => ({ ...current, payment_method: e.target.value, installments_count: e.target.value === 'credit' ? '1' : '1', installments_paid: e.target.value === 'credit' ? '0' : '1' }))}><option value="pix">Pix</option><option value="credit">Crédito</option><option value="debit">Débito</option><option value="cash">Dinheiro</option><option value="transfer">Transferência</option></select></label>
              <label>Parcelas<input type="number" min="1" max="48" value={expenseForm.installments_count} onChange={e => setExpenseForm(current => ({ ...current, installments_count: e.target.value, installments_paid: String(Math.min(Number(current.installments_paid), Number(e.target.value))) }))} disabled={expenseForm.payment_method !== 'credit'}/></label>
              <label>Parcelas pagas<input type="number" min="0" max="48" value={expenseForm.installments_paid} onChange={e => setExpenseForm(current => ({ ...current, installments_paid: e.target.value }))} disabled={expenseForm.payment_method !== 'credit'}/></label>
              <label>Fornecedor<input value={expenseForm.supplier} onChange={e => setExpenseForm(current => ({ ...current, supplier: e.target.value }))} placeholder="Opcional"/></label>
              <label className="full">Observações<input value={expenseForm.description} onChange={e => setExpenseForm(current => ({ ...current, description: e.target.value }))} placeholder="Detalhes da compra..."/></label>
              <button className="button button-primary" type="submit" disabled={busy}><Plus size={16}/> Registrar compra</button>
            </form>
          </section>
          <section className="resultado-panel">
            <div className="resultado-panel-heading"><div><span className="eyebrow">CONTROLE FINANCEIRO</span><h2>Despesas e <em>equipamentos.</em></h2></div></div>
            <div className="resultado-investment-stats"><div><small>Investimentos (valor cheio)</small><strong>{money(totalSummary.investment)}</strong></div><div><small>Despesas operacionais</small><strong>{money(operationalExpenses.reduce((sum,item) => sum + Number(item.total_amount || 0), 0))}</strong></div><div><small>Valor já pago</small><strong>{money(expenses.reduce((sum,item) => sum + (item.payment_method === 'credit' ? Number(item.total_amount) * Number(item.installments_paid) / Math.max(1,Number(item.installments_count)) : Number(item.total_amount)),0))}</strong></div></div>
            <div className="resultado-cost-list">{expenses.map(item => <article key={item.id}><div><strong>{item.title}</strong><small>{dateLabel(item.purchase_date)} · {item.expense_type === 'investment' ? 'Investimento' : 'Operacional'} · {item.payment_method === 'credit' ? item.installments_paid + '/' + item.installments_count + ' parcelas pagas' : item.payment_method.toUpperCase()}</small></div><b>{money(item.total_amount)}</b></article>)}</div>
          </section>
        </>}

        {tab === 'sales' && <>
          <section className="resultado-panel">
            <div className="resultado-panel-heading"><div><span className="eyebrow">VENDAS REGISTRADAS</span><h2>Taxas e <em>fretes.</em></h2><p>O valor vendido permanece intacto. Taxas e fretes reduzem o lucro e o caixa; informe apenas o custo efetivamente pago pela empresa.</p></div><label className="resultado-month-picker">Mês<input type="month" value={month} onChange={e => setMonth(e.target.value)}/></label></div>
            {monthSales.length ? <div className="resultado-sales-list">{monthSales.map(sale => <SaleCostEditor key={sale.id} sale={sale} busy={busy} onSave={updateSaleCost} onConfirmItemCost={confirmItemCost}/>)}</div> : <div className="empty-state">Nenhuma venda neste mês.</div>}
          </section>
        </>}
      </>}
    </main>
  </>;
}

function SaleCostEditor({ sale, busy, onSave, onConfirmItemCost }) {
  const [fee, setFee] = useState(String(sale.fee_amount || 0));
  const [shipping, setShipping] = useState(String(sale.shipping_cost || 0));
  return <article className="resultado-sale-row">
    <div className="resultado-sale-info">
      <strong>{dateLabel(String(sale.sold_at).slice(0,10))} · {money(sale.total_amount)}</strong>
      <small>{(sale.sale_items || []).map(item => item.product_name + ' × ' + item.quantity).join(' · ')}</small>
      <div className="resultado-sale-item-costs">
        {(sale.sale_items || []).map(item => <SaleItemCostReview key={item.id} item={item} busy={busy} onConfirm={onConfirmItemCost}/>)}
      </div>
    </div>
    <div className="resultado-sale-inputs">
      <label>Taxas (R$)<input type="number" min="0" step="0.01" value={fee} onChange={e => setFee(e.target.value)}/></label>
      <label>Frete (R$)<input type="number" min="0" step="0.01" value={shipping} onChange={e => setShipping(e.target.value)}/></label>
      <button type="button" className="button button-outline" disabled={busy} onClick={() => { void onSave(sale, fee, shipping); }}><Save size={14}/> Salvar custos</button>
    </div>
  </article>;
}

function SaleItemCostReview({ item, busy, onConfirm }) {
  const [unitCost, setUnitCost] = useState(item.unit_cost_snapshot == null ? '' : String(item.unit_cost_snapshot));
  useEffect(() => { setUnitCost(item.unit_cost_snapshot == null ? '' : String(item.unit_cost_snapshot)); }, [item.unit_cost_snapshot]);
  const status = item.unit_cost_snapshot == null ? 'Pendente' : item.unit_cost_source === 'confirmed' ? 'Confirmado' : item.unit_cost_source === 'estimated' ? 'Estimado' : 'Histórico';
  return <div className="resultado-sale-item-cost">
    <div><strong>{item.product_name}</strong><small>{status} · {item.unit_cost_snapshot == null ? 'sem custo registrado' : money(item.unit_cost_snapshot) + ' / unidade'}</small></div>
    <label>Custo unitário (R$)<input type="number" min="0" step="0.0001" value={unitCost} onChange={e => setUnitCost(e.target.value)} placeholder="Informe o custo real"/></label>
    <button type="button" className="button button-outline" disabled={busy || unitCost === ''} onClick={() => void onConfirm(item, unitCost)}>{item.unit_cost_source === 'confirmed' ? 'Atualizar confirmação' : 'Confirmar custo'}</button>
  </div>;
}
