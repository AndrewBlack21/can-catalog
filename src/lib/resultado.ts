export const money = value => Number(value || 0).toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' });

export function calculateFinancialSummary({ sales = [], expenses = [], items = [] }) {
  const revenue = sales.reduce((sum, sale) => sum + Number(sale.total_amount || 0), 0);
  const fees = sales.reduce((sum, sale) => sum + Number(sale.fee_amount || 0), 0);
  const shipping = sales.reduce((sum, sale) => sum + Number(sale.shipping_cost || 0), 0);
  const productionCost = items.reduce((sum, item) => sum + Number(item.quantity || 0) * Number(item.unit_cost_snapshot || 0), 0);
  const grossProfit = revenue - productionCost;
  // Compras de materiais/insumos entram no caixa; o custo é reconhecido na venda
  // pela ficha/lote, evitando descontar a mesma matéria-prima duas vezes.
  const materialCategories = new Set(['materials', 'filament', 'packaging']);
  const operationalExpenses = expenses
    .filter(item => item.expense_type !== 'investment' && !materialCategories.has(item.category))
    .reduce((sum, item) => sum + Number(item.total_amount || 0), 0);
  const netProfit = revenue - productionCost - fees - shipping - operationalExpenses;
  const investment = expenses.filter(item => item.expense_type === 'investment').reduce((sum, item) => sum + Number(item.total_amount || 0), 0);
  const paid = expenses.reduce((sum, item) => {
    const amount = Number(item.total_amount || 0);
    const count = Math.max(1, Number(item.installments_count || 1));
    const installmentsPaid = Math.min(count, Number(item.installments_paid || 0));
    return sum + (item.payment_method === 'credit' ? amount * installmentsPaid / count : amount);
  }, 0);
  const cashBeforeExpenses = revenue - fees - shipping;
  return {
    revenue, fees, shipping, productionCost, operationalExpenses, grossProfit, netProfit, investment,
    recovered: Math.min(Math.max(0, netProfit), investment),
    remainingInvestment: Math.max(0, investment - netProfit),
    cashBalance: cashBeforeExpenses - paid,
    margin: revenue > 0 ? netProfit / revenue * 100 : 0,
    missingCostItems: items.filter(item => item.unit_cost_snapshot == null).length,
  };
}

export function monthKey(value) {
  // Postgres DATE arrives as YYYY-MM-DD; keep it calendar-local, not UTC-parsed.
  if (typeof value === 'string' && /^\\d{4}-\\d{2}-\\d{2}$/.test(value)) return value.slice(0, 7);
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return '';
  return `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, '0')}`;
}

export function getEffectiveCost(versions, productId, date) {
  return (versions || [])
    .filter(item => item.product_id === productId && item.effective_from <= date)
    .sort((a, b) => b.effective_from.localeCompare(a.effective_from))[0] || null;
}
