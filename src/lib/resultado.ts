export const money = value => Number(value || 0).toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' });

export function calculateFinancialSummary({ sales = [], expenses = [], items = [] }) {
  const revenue = sales.reduce((sum, sale) => sum + Number(sale.total_amount || 0), 0);
  const fees = sales.reduce((sum, sale) => sum + Number(sale.fee_amount || 0), 0);
  const shipping = sales.reduce((sum, sale) => sum + Number(sale.shipping_cost || 0), 0);
  // Custos estimados ficam separados: só custos históricos ou confirmados
  // entram no resultado principal. Assim uma estimativa não se passa por fato.
  const confirmedItems = items.filter(item => item.unit_cost_snapshot != null && item.unit_cost_source !== 'estimated');
  const estimatedItems = items.filter(item => item.unit_cost_snapshot != null && item.unit_cost_source === 'estimated');
  const productionCost = confirmedItems.reduce((sum, item) => sum + Number(item.quantity || 0) * Number(item.unit_cost_snapshot || 0), 0);
  const estimatedProductionCost = estimatedItems.reduce((sum, item) => sum + Number(item.quantity || 0) * Number(item.unit_cost_snapshot || 0), 0);
  const grossProfit = revenue - productionCost;
  // Compras de materiais/insumos entram no caixa; o custo é reconhecido na venda
  // pela ficha/lote, evitando descontar a mesma matéria-prima duas vezes.
  const materialCategories = new Set(['materials', 'filament', 'packaging']);
  const operationalExpenses = expenses
    .filter(item => item.expense_type !== 'investment' && !materialCategories.has(item.category))
    .reduce((sum, item) => sum + Number(item.total_amount || 0), 0);
  const netProfit = revenue - productionCost - fees - shipping - operationalExpenses;
  const estimatedNetProfit = netProfit - estimatedProductionCost;
  const investment = expenses.filter(item => item.expense_type === 'investment').reduce((sum, item) => sum + Number(item.total_amount || 0), 0);
  const paid = expenses.reduce((sum, item) => {
    const amount = Number(item.total_amount || 0);
    const count = Math.max(1, Number(item.installments_count || 1));
    const installmentsPaid = Math.min(count, Number(item.installments_paid || 0));
    return sum + (item.payment_method === 'credit' ? amount * installmentsPaid / count : amount);
  }, 0);
  const cashBeforeExpenses = revenue - fees - shipping;
  return {
    revenue, fees, shipping, productionCost, estimatedProductionCost, estimatedNetProfit,
    confirmedCostItems: confirmedItems.length, estimatedCostItems: estimatedItems.length,
    operationalExpenses, grossProfit, netProfit, investment,
    recovered: Math.min(Math.max(0, netProfit), investment),
    remainingInvestment: Math.max(0, investment - netProfit),
    cashBalance: cashBeforeExpenses - paid,
    margin: revenue > 0 ? netProfit / revenue * 100 : 0,
    missingCostItems: items.filter(item => item.unit_cost_snapshot == null).length,
  };
}

export function monthKey(value) {
  // Postgres DATE arrives as YYYY-MM-DD; keep it calendar-local, not UTC-parsed.
  if (typeof value === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(value)) return value.slice(0, 7);
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return '';
  return `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, '0')}`;
}

export function getEffectiveCost(versions, productId, date) {
  return (versions || [])
    .filter(item => item.product_id === productId && item.effective_from <= date)
    .sort((a, b) => b.effective_from.localeCompare(a.effective_from))[0] || null;
}

// Análise produção x venda de um produto. `unitCost` é o unit_cost da ficha
// vigente (número), nunca o objeto da ficha. Sem venda, a base é o preço de
// tabela e isso fica explícito em `baseLabel`/`hasSale`.
export function analyzeProduct({ listPrice = 0, averageSoldPrice = null, unitCost = null, quantity = 0 } = {}) {
  const tablePrice = Number(listPrice || 0);
  const soldPrice = averageSoldPrice == null ? null : Number(averageSoldPrice);
  const hasSale = Number(quantity || 0) > 0 && soldPrice != null && Number.isFinite(soldPrice) && soldPrice > 0;
  const hasCost = unitCost != null && Number.isFinite(Number(unitCost)) && Number(unitCost) >= 0;
  const cost = hasCost ? Number(unitCost) : null;
  const basePrice = hasSale ? soldPrice : (tablePrice > 0 ? tablePrice : null);
  const baseLabel = hasSale ? 'preço médio vendido' : (basePrice != null ? 'preço de tabela (sem vendas)' : null);

  if (!hasCost) {
    return { hasCost, hasSale, unitCost: null, basePrice, baseLabel, unitProfit: null, margin: null, status: 'missing-cost', alert: 'Custo não cadastrado' };
  }
  if (basePrice == null) {
    return { hasCost, hasSale, unitCost: cost, basePrice: null, baseLabel: null, unitProfit: null, margin: null, status: 'no-sale', alert: 'Sem vendas e sem preço de tabela para calcular margem' };
  }

  const unitProfit = basePrice - cost;
  const margin = unitProfit / basePrice * 100;
  const status = margin < 0 ? 'negative' : margin < 20 ? 'low' : 'healthy';
  const marginAlert = status === 'negative'
    ? 'Margem negativa — produzindo no prejuízo'
    : status === 'low' ? 'Margem baixa (abaixo de 20%)' : 'Margem saudável';
  return {
    hasCost, hasSale, unitCost: cost, basePrice, baseLabel, unitProfit, margin, status,
    alert: hasSale ? marginAlert : `Sem vendas ainda — pela tabela: ${marginAlert.toLowerCase()}`,
  };
}

// Selo positivo/negativo do resultado da empresa (mês ou acumulado).
export function getResultStatus(netProfit) {
  const value = Number(netProfit || 0);
  if (value > 0) return { status: 'positive', label: 'Empresa positiva' };
  if (value < 0) return { status: 'negative', label: 'Empresa negativa' };
  return { status: 'neutral', label: 'Empresa no zero a zero' };
}

// Retorna a sequência inclusiva de meses no formato YYYY-MM.
export function listMonthsBetween(startMonth, endMonth) {
  if (!/^\d{4}-\d{2}$/.test(startMonth || '') || !/^\d{4}-\d{2}$/.test(endMonth || '') || startMonth > endMonth) return [];
  const [startYear, startIndex] = startMonth.split('-').map(Number);
  const [endYear, endIndex] = endMonth.split('-').map(Number);
  const result = [];
  let year = startYear;
  let month = startIndex;
  while (year < endYear || (year === endYear && month <= endIndex)) {
    result.push(`${year}-${String(month).padStart(2, '0')}`);
    month += 1;
    if (month > 12) { month = 1; year += 1; }
  }
  return result;
}

export function shiftMonth(monthValue, offset) {
  if (!/^\d{4}-\d{2}$/.test(monthValue || '')) return '';
  const [year, month] = monthValue.split('-').map(Number);
  const date = new Date(year, month - 1 + Number(offset || 0), 1);
  return `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, '0')}`;
}

// Agrupa os registros por mês civil. Meses sem movimentação permanecem na série.
export function groupFinancialDataByMonth({ sales = [], items = null, expenses = [], startMonth, endMonth } = {}) {
  const salesWithItems = sales.map(sale => ({
    ...sale,
    sale_items: sale.sale_items || (items || []).filter(item => item.sale_id === sale.id)
  }));
  const months = listMonthsBetween(startMonth, endMonth);
  return months.map(month => {
    const monthSales = salesWithItems.filter(sale => monthKey(sale.sold_at) === month);
    const saleIds = new Set(monthSales.map(sale => sale.id));
    const monthItems = monthSales.flatMap(sale => sale.sale_items || []);
    const standaloneItems = (items || []).filter(item => item.sale_id && saleIds.has(item.sale_id));
    const resolvedItems = monthItems.length ? monthItems : standaloneItems;
    const monthExpenses = expenses.filter(expense => monthKey(expense.purchase_date) === month);
    const summary = calculateFinancialSummary({ sales: monthSales, items: resolvedItems, expenses: monthExpenses });
    const unitsSold = resolvedItems.reduce((sum, item) => sum + Number(item.quantity || 0), 0);
    return {
      month, sales: monthSales, items: resolvedItems, expenses: monthExpenses, summary,
      orders: monthSales.length, unitsSold,
      averageTicket: monthSales.length ? summary.revenue / monthSales.length : 0
    };
  });
}

export function summarizeSixMonthPeriod(monthlyData = [], referenceMonth) {
  const months = listMonthsBetween(shiftMonth(referenceMonth, -5), referenceMonth);
  const rowsByMonth = new Map((monthlyData || []).map(row => [row.month, row]));
  const rows = months.map(month => rowsByMonth.get(month) || {
    month, sales: [], items: [], expenses: [], orders: 0, unitsSold: 0, averageTicket: 0,
    summary: calculateFinancialSummary()
  });
  const sum = key => rows.reduce((total, row) => total + Number(row.summary?.[key] || 0), 0);
  const revenue = sum('revenue');
  const orders = rows.reduce((total, row) => total + Number(row.orders ?? row.sales?.length ?? 0), 0);
  const unitsSold = rows.reduce((total, row) => total + Number(row.unitsSold || 0), 0);
  const netProfit = sum('netProfit');
  return {
    startMonth: months[0] || '', endMonth: referenceMonth, months,
    revenue, orders, unitsSold,
    productionCost: sum('productionCost'), estimatedProductionCost: sum('estimatedProductionCost'),
    fees: sum('fees'), shipping: sum('shipping'), operationalExpenses: sum('operationalExpenses'),
    netProfit, margin: revenue > 0 ? netProfit / revenue * 100 : 0,
    averageTicket: orders > 0 ? revenue / orders : 0,
    averageMonthlyRevenue: revenue / 6,
    estimatedCostItems: rows.reduce((total, row) => total + Number(row.summary?.estimatedCostItems || 0), 0),
    missingCostItems: rows.reduce((total, row) => total + Number(row.summary?.missingCostItems || 0), 0),
  };
}

export function compareFinancialPeriods(current = {}, previous = {}) {
  const metrics = ['revenue', 'orders', 'averageTicket', 'unitsSold', 'productionCost', 'fees', 'shipping', 'operationalExpenses', 'netProfit', 'margin', 'averageMonthlyRevenue'];
  const indicators = {};
  metrics.forEach(key => {
    const currentValue = Number(current[key] || 0);
    const previousValue = Number(previous[key] || 0);
    const absolute = currentValue - previousValue;
    const hasBase = previousValue !== 0;
    indicators[key] = {
      current: currentValue, previous: previousValue, absolute,
      percentage: hasBase ? absolute / Math.abs(previousValue) * 100 : null,
      hasBase, isNew: !hasBase && currentValue !== 0,
      direction: absolute > 0 ? 'positive' : absolute < 0 ? 'negative' : 'neutral',
      unit: key === 'margin' ? 'pp' : 'value'
    };
  });
  return indicators;
}

