import { useCallback, useEffect, useMemo, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { ArrowLeft, BarChart3, Boxes, CalendarDays, CircleAlert, CircleDollarSign, Coins, Package, Plus, Printer, PackagePlus, RefreshCw, Save, TrendingUp, Wallet } from 'lucide-react';
import Header from '../../components/Header.jsx';
import { supabase } from '../../lib/supabase.js';
import { calculateFinancialSummary, getEffectiveCost, money, monthKey } from '../../lib/resultado.ts';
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

export default function ResultadoPage() {
  const [products, setProducts] = useState([]);
  const [costs, setCosts] = useState([]);
  const [sales, setSales] = useState([]);
  const [expenses, setExpenses] = useState([]);
  const [batches, setBatches] = useState([]);
  const [costForm, setCostForm] = useState(blankCost);
  const [expenseForm, setExpenseForm] = useState(blankExpense);
  const [month, setMonth] = useState(currentMonth);
  const [tab, setTab] = useState('overview');
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  const navigate = useNavigate();

  const loadData = useCallback(async () => {
    setLoading(true); setError('');
    const results = await Promise.all([
      supabase.from('products').select('id,name,price,price_mode').order('name'),
      supabase.from('product_cost_versions').select('*').order('effective_from', { ascending: false }),
      supabase.from('sales').select('id,sold_at,total_amount,fee_amount,shipping_cost,notes,sale_items(id,product_id,product_name,quantity,unit_price,line_total,unit_cost_snapshot)').order('sold_at', { ascending: false }).limit(1500),
      supabase.from('can_expenses').select('id,title,category,supplier,purchase_date,total_amount,payment_method,installments_count,installments_paid,expense_type,description').order('purchase_date', { ascending: false }).limit(1500),
      supabase.from('production_batches').select('id,produced_at,quantity,total_cost,status').order('produced_at', { ascending: false }).limit(1500)
    ]);
    const failed = results.find(result => result.error);
    if (failed) setError('Não foi possível carregar os dados financeiros. ' + failed.error.message);
    else {
      setProducts(results[0].data || []);
      setCosts(results[1].data || []);
      setSales(results[2].data || []);
      setExpenses(results[3].data || []);
      setBatches(results[4].data || []);
    }
    setLoading(false);
  }, []);

  useEffect(() => { void loadData(); }, [loadData]);

  const monthSales = useMemo(() => sales.filter(sale => monthKey(sale.sold_at) === month), [sales, month]);
  const monthItems = useMemo(() => monthSales.flatMap(sale => sale.sale_items || []), [monthSales]);
  const monthBatches = useMemo(() => batches.filter(batch => batch.status === 'completed' && monthKey(batch.produced_at) === month), [batches, month]);
  const monthProducedUnits = monthBatches.reduce((sum, batch) => sum + Number(batch.quantity || 0), 0);
  const monthProducedCost = monthBatches.reduce((sum, batch) => sum + Number(batch.total_cost || 0), 0);
  const monthSummary = useMemo(() => calculateFinancialSummary({ sales: monthSales, items: monthItems, expenses: expenses.filter(item => monthKey(item.purchase_date) === month) }), [monthSales, monthItems, expenses, month]);
  const allItems = useMemo(() => sales.flatMap(sale => sale.sale_items || []), [sales]);
  const totalSummary = useMemo(() => calculateFinancialSummary({ sales, items: allItems, expenses }), [sales, allItems, expenses]);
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
    else { setCostForm(blankCost()); await loadData(); setNotice('Ficha de custo salva. O preço de venda não foi alterado.'); }
    setBusy(false);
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
    else { setExpenseForm(blankExpense()); await loadData(); setNotice('Despesa registrada.'); }
    setBusy(false);
  }

  async function updateSaleCost(sale, feeValue, shippingValue) {
    const fee = Number(feeValue), shipping = Number(shippingValue);
    if (!Number.isFinite(fee) || fee < 0 || !Number.isFinite(shipping) || shipping < 0) { setError('Informe valores válidos.'); return; }
    setBusy(true); setError(''); setNotice('');
    const { error: updateError } = await supabase.from('sales').update({ fee_amount: fee, shipping_cost: shipping }).eq('id', sale.id);
    if (updateError) setError('Não foi possível atualizar a venda: ' + updateError.message);
    else { await loadData(); setNotice('Taxa/frete atualizado para esta venda.'); }
    setBusy(false);
  }

  async function backfillCosts() {
    const missing = sales.flatMap(sale => (sale.sale_items || []).filter(item => item.unit_cost_snapshot == null).map(item => ({ ...item, soldAt: sale.sold_at })));
    if (!missing.length) { setNotice('Todas as vendas já possuem custo registrado.'); return; }
    const candidates = missing.map(item => ({ item, cost: getEffectiveCost(costs, item.product_id, String(item.soldAt).slice(0, 10)) })).filter(row => row.cost);
    if (!candidates.length) { setError('Cadastre primeiro a ficha de custo dos produtos para preencher o histórico.'); return; }
    if (!window.confirm('Preencher o custo histórico de ' + candidates.length + ' item(ns) usando a ficha de custo vigente na data de cada venda? O valor de venda não será alterado.')) return;
    setBusy(true); setError(''); setNotice('');
    let failed = false;
    for (const { item, cost } of candidates) {
      const { error: updateError } = await supabase.from('sale_items').update({ unit_cost_snapshot: Number(cost.unit_cost) }).eq('id', item.id);
      if (updateError) { setError('Falha ao preencher um item: ' + updateError.message); failed = true; break; }
    }
    await loadData(); setBusy(false);
    if (!failed) setNotice(candidates.length + ' item(ns) receberam custo histórico.');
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
          <button className="button button-outline" type="button" onClick={() => void loadData()} disabled={loading || busy}><RefreshCw size={15}/> Atualizar</button>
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
          <section className="resultado-period">
            <div><span className="eyebrow">PERÍODO DE ANÁLISE</span><h2>Resumo <em>mensal</em></h2></div>
            <label>Mês de referência<input type="month" value={month} onChange={event => setMonth(event.target.value)}/></label>
          </section>
          <section className="resultado-metrics">
            <Metric icon={CircleDollarSign} label="Faturamento do mês" value={money(monthSummary.revenue)} detail={monthSales.length + ' pedido(s)'}/>
            <Metric icon={Boxes} label="Custo de produção" value={money(monthSummary.productionCost)} detail={monthSummary.missingCostItems + ' item(ns) sem custo'}/>
            <Metric icon={TrendingUp} label="Lucro líquido estimado" value={money(monthSummary.netProfit)} detail={'Margem ' + monthSummary.margin.toFixed(1).replace('.', ',') + '% · após despesas'}/>
            <Metric icon={Wallet} label="Caixa após pagamentos" value={money(monthSummary.cashBalance)} detail="Receita líquida menos valores pagos"/>
          </section>
          <section className="resultado-panel">
            <div className="resultado-panel-heading"><div><span className="eyebrow">CONTROLE DE FABRICAÇÃO</span><h2>Produção do <em>mês.</em></h2><p>Estes valores mostram o que foi fabricado e o custo histórico dos lotes. Não são somados novamente ao lucro: o custo entra no resultado quando a unidade é vendida.</p></div><button className="button button-outline" type="button" onClick={() => navigate("/adm/producao/lotes")}>Ver lotes e registrar</button></div>
            <div className="resultado-investment-stats"><div><small>Unidades produzidas</small><strong>{monthProducedUnits}</strong></div><div><small>Custo dos lotes produzidos</small><strong>{money(monthProducedCost)}</strong></div><div><small>Lotes concluídos</small><strong>{monthBatches.length}</strong></div></div>
          </section>
          <section className="resultado-panel">
            <div className="resultado-panel-heading"><div><span className="eyebrow">RETORNO DO INVESTIMENTO</span><h2>Recuperação do <em>caixa.</em></h2><p>A recuperação considera o resultado acumulado depois dos custos de produção, taxas, fretes e despesas operacionais. Equipamentos ficam classificados separadamente.</p></div><strong>{money(totalSummary.recovered)} <small>recuperados</small></strong></div>
            <div className="resultado-progress"><span style={{ width: (totalSummary.investment ? Math.min(100, totalSummary.recovered / totalSummary.investment * 100) : 0) + '%' }}/></div>
            <div className="resultado-investment-stats"><div><small>Total investido</small><strong>{money(totalSummary.investment)}</strong></div><div><small>Falta recuperar</small><strong>{money(totalSummary.remainingInvestment)}</strong></div><div><small>Lucro líquido acumulado*</small><strong>{money(totalSummary.netProfit)}</strong></div></div>
            <p className="resultado-footnote">* Estimativa com base nos registros lançados. Compras de investimento não reduzem o lucro operacional, mas entram no controle de caixa e na recuperação do capital.</p>
          </section>
          <section className="resultado-panel">
            <div className="resultado-panel-heading"><div><span className="eyebrow">DESEMPENHO POR PRODUTO</span><h2>O que mais <em>vende.</em></h2></div><button className="button button-outline" onClick={() => setTab('costs')}>Configurar custos</button></div>
            {productPerformance.length ? <div className="resultado-product-list">{productPerformance.map(row => <article key={row.name}><div><strong>{row.name}</strong><small>{row.quantity} unidade(s) · receita {money(row.revenue)}</small></div><div className="resultado-product-profit"><strong>{row.hasMissingCost ? 'Custo pendente' : money(row.profit)}</strong><small>{row.hasMissingCost ? 'Cadastre o custo' : 'Lucro antes de taxas/frete'}</small></div></article>)}</div> : <div className="empty-state">Não há vendas registradas neste mês.</div>}
          </section>
          <section className="resultado-panel">
            <div className="resultado-panel-heading"><div><span className="eyebrow">HISTÓRICO</span><h2>Visão <em>acumulada.</em></h2></div><button className="button button-outline" onClick={backfillCosts} disabled={busy}>Preencher custos das vendas antigas</button></div>
            <div className="resultado-investment-stats"><div><small>Receita líquida</small><strong>{money(totalSummary.revenue - totalSummary.fees - totalSummary.shipping)}</strong></div><div><small>Lucro líquido acumulado</small><strong>{money(totalSummary.netProfit)}</strong></div><div><small>Itens sem custo histórico</small><strong>{totalSummary.missingCostItems}</strong></div></div>
          </section>
        </>}

        {tab === 'costs' && <>
          <section className="resultado-panel">
            <div className="resultado-panel-heading"><div><span className="eyebrow">FICHA DE CUSTO</span><h2>Quanto custa <em>produzir?</em></h2><p>Use esta ficha apenas para custos manuais. Se o produto já tem uma ficha automática em Configuração de Produção, não informe o filamento novamente: isso duplicaria o custo. A vigência define a partir de quando este custo vale.</p></div></div>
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
              <button className="button button-primary" type="submit" disabled={busy}><Save size={16}/> Salvar ficha de custo</button>
            </form>
          </section>
          <section className="resultado-panel">
            <div className="resultado-panel-heading"><div><span className="eyebrow">CUSTOS VIGENTES E HISTÓRICOS</span><h2>Fichas por <em>produto.</em></h2></div></div>
            {costs.length ? <div className="resultado-cost-list">{costs.map(cost => <article key={cost.id}><div><strong>{products.find(p => p.id === cost.product_id)?.name || 'Produto removido'}</strong><small>Vigente desde {dateLabel(cost.effective_from)}</small><small>Filamento {money(cost.filament_cost)} · Embalagem {money(cost.packaging_cost)} · Cola {money(cost.glue_cost)} · Energia {money(cost.energy_cost)} · Outros {money(cost.other_cost)}</small></div><b>{money(cost.unit_cost)}</b></article>)}</div> : <div className="empty-state">Nenhuma ficha de custo cadastrada.</div>}
          </section>
        </>}

        {tab === 'analysis' && <section className="resultado-panel">
          <div className="resultado-panel-heading"><div><span className="eyebrow">RENTABILIDADE</span><h2>Análise por <em>produto.</em></h2><p>Preço de tabela, preço médio efetivamente vendido, margem e alertas. Produtos sem custo completo ficam sinalizados e não entram no cálculo de margem.</p></div></div>
          <div className="resultado-cost-list">{products.map(product => {
            const items = allItems.filter(item => item.product_id === product.id);
            const quantity = items.reduce((sum, item) => sum + Number(item.quantity || 0), 0);
            const soldRevenue = items.reduce((sum, item) => sum + Number(item.line_total ?? (Number(item.quantity || 0) * Number(item.unit_price || 0))), 0);
            const averageSoldPrice = quantity > 0 ? soldRevenue / quantity : null;
            const unitCost = getEffectiveCost(costs, product.id, today());
            const hasCost = Number.isFinite(Number(unitCost)) && unitCost !== null && Number(unitCost) >= 0;
            const margin = hasCost && averageSoldPrice !== null && averageSoldPrice > 0 ? ((averageSoldPrice - Number(unitCost)) / averageSoldPrice) * 100 : null;
            const listPrice = Number(product.price || 0);
            const alert = !hasCost ? 'Custo não cadastrado' : margin === null ? 'Sem vendas para calcular margem' : margin < 20 ? 'Margem baixa (abaixo de 20%)' : 'Margem saudável';
            return <article key={product.id}><div><strong>{product.name}</strong><small>Preço de tabela: {money(listPrice)} · Preço médio vendido: {averageSoldPrice === null ? 'Sem vendas' : money(averageSoldPrice)} · {quantity} unidade(s)</small><small>{alert}{margin === null ? '' : ' · Margem ' + margin.toFixed(1).replace('.', ',') + '%'}</small></div><b>{hasCost ? money(Number(unitCost)) + ' / un.' : 'Custo pendente'}</b></article>;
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
            {monthSales.length ? <div className="resultado-sales-list">{monthSales.map(sale => <SaleCostEditor key={sale.id} sale={sale} busy={busy} onSave={updateSaleCost}/>)}</div> : <div className="empty-state">Nenhuma venda neste mês.</div>}
          </section>
        </>}
      </>}
    </main>
  </>;
}

function SaleCostEditor({ sale, busy, onSave }) {
  const [fee, setFee] = useState(String(sale.fee_amount || 0));
  const [shipping, setShipping] = useState(String(sale.shipping_cost || 0));
  return <article className="resultado-sale-row">
    <div className="resultado-sale-info"><strong>{dateLabel(String(sale.sold_at).slice(0,10))} · {money(sale.total_amount)}</strong><small>{(sale.sale_items || []).map(item => item.product_name + ' × ' + item.quantity).join(' · ')}</small></div>
    <div className="resultado-sale-inputs">
      <label>Taxas (R$)<input type="number" min="0" step="0.01" value={fee} onChange={e => setFee(e.target.value)}/></label>
      <label>Frete (R$)<input type="number" min="0" step="0.01" value={shipping} onChange={e => setShipping(e.target.value)}/></label>
      <button type="button" className="button button-outline" disabled={busy} onClick={() => { void onSave(sale, fee, shipping); }}><Save size={14}/> Salvar custos</button>
    </div>
  </article>;
}
