import { describe, expect, it } from 'vitest';
import { analyzeProduct, calculateFinancialSummary, getEffectiveCost, getResultStatus, monthKey } from './resultado.ts';

describe('calculateFinancialSummary', () => {
  it('separa custo de produção, taxas, frete e investimento', () => {
    const result = calculateFinancialSummary({
      sales: [{ total_amount: 200, fee_amount: 10, shipping_cost: 5 }],
      items: [{ quantity: 2, unit_cost_snapshot: 30 }],
      expenses: [{ expense_type: 'investment', total_amount: 500, payment_method: 'pix' }]
    });
    expect(result.productionCost).toBe(60);
    expect(result.netProfit).toBe(125);
    expect(result.investment).toBe(500);
    expect(result.recovered).toBe(125);
    expect(result.remainingInvestment).toBe(375);
  });

  it('desconta despesas operacionais do lucro, sem misturar investimentos', () => {
    const result = calculateFinancialSummary({
      sales: [{ total_amount: 500, fee_amount: 10, shipping_cost: 20 }],
      items: [{ quantity: 2, unit_cost_snapshot: 50 }],
      expenses: [
        { expense_type: 'operational', total_amount: 40, payment_method: 'pix' },
        { expense_type: 'investment', total_amount: 300, payment_method: 'pix' }
      ]
    });
    expect(result.netProfit).toBe(330);
    expect(result.investment).toBe(300);
    expect(result.cashBalance).toBe(130);
  });

  it('não desconta compras de material do lucro, pois o custo entra na venda', () => {
    const result = calculateFinancialSummary({
      sales: [{ total_amount: 100, fee_amount: 0, shipping_cost: 0 }],
      items: [{ quantity: 1, unit_cost_snapshot: 20 }],
      expenses: [
        { category: 'filament', expense_type: 'operational', total_amount: 80, payment_method: 'pix' },
        { category: 'other', expense_type: 'operational', total_amount: 10, payment_method: 'pix' }
      ]
    });
    expect(result.netProfit).toBe(70);
    expect(result.cashBalance).toBe(10);
  });

  it('sinaliza itens sem custo histórico', () => {
    const result = calculateFinancialSummary({ items: [{ quantity: 1, unit_cost_snapshot: null }] });
    expect(result.missingCostItems).toBe(1);
  });

  it('separa custos estimados e não os mistura ao resultado confirmado', () => {
    const result = calculateFinancialSummary({
      sales: [{ total_amount: 200, fee_amount: 10, shipping_cost: 0 }],
      items: [
        { quantity: 1, unit_cost_snapshot: 30, unit_cost_source: 'historical' },
        { quantity: 2, unit_cost_snapshot: 20, unit_cost_source: 'estimated' },
        { quantity: 1, unit_cost_snapshot: 10, unit_cost_source: 'confirmed' }
      ]
    });
    expect(result.productionCost).toBe(40);
    expect(result.estimatedProductionCost).toBe(40);
    expect(result.netProfit).toBe(150);
    expect(result.estimatedNetProfit).toBe(110);
    expect(result.confirmedCostItems).toBe(2);
    expect(result.estimatedCostItems).toBe(1);
  });

  it('calcula parcelas pagas no cartão para o caixa', () => {
    const result = calculateFinancialSummary({
      expenses: [{ total_amount: 120, payment_method: 'credit', installments_count: 4, installments_paid: 2 }]
    });
    expect(result.cashBalance).toBe(-60);
  });
});

describe('cost history', () => {
  it('selects the cost version effective on the sale date', () => {
    const versions = [
      { product_id: 'p1', effective_from: '2026-01-01', unit_cost: 10 },
      { product_id: 'p1', effective_from: '2026-03-01', unit_cost: 14 }
    ];
    expect(getEffectiveCost(versions, 'p1', '2026-02-10').unit_cost).toBe(10);
    expect(getEffectiveCost(versions, 'p1', '2026-04-10').unit_cost).toBe(14);
  });

  it('keeps date-only values in their calendar month', () => {
    expect(monthKey('2026-12-01')).toBe('2026-12');
    expect(monthKey('2026-11-30')).toBe('2026-11');
  });

  it('formats month keys consistently', () => {
    expect(monthKey('2026-12-03T10:00:00.000Z')).toMatch(/^2026-\d{2}$/);
  });
});

describe('analyzeProduct (produção x venda)', () => {
  it('margem saudável usando o preço médio vendido', () => {
    const result = analyzeProduct({ listPrice: 100, averageSoldPrice: 90, unitCost: 45, quantity: 4 });
    expect(result.hasCost).toBe(true);
    expect(result.baseLabel).toBe('preço médio vendido');
    expect(result.unitProfit).toBe(45);
    expect(result.margin).toBeCloseTo(50);
    expect(result.status).toBe('healthy');
  });

  it('margem negativa quando o custo passa do preço de venda', () => {
    const result = analyzeProduct({ listPrice: 50, averageSoldPrice: 50, unitCost: 65, quantity: 2 });
    expect(result.unitProfit).toBe(-15);
    expect(result.margin).toBeCloseTo(-30);
    expect(result.status).toBe('negative');
  });

  it('margem baixa abaixo de 20%', () => {
    const result = analyzeProduct({ listPrice: 100, averageSoldPrice: 100, unitCost: 90, quantity: 1 });
    expect(result.margin).toBeCloseTo(10);
    expect(result.status).toBe('low');
  });

  it('sem venda usa o preço de tabela e deixa a base clara', () => {
    const result = analyzeProduct({ listPrice: 80, averageSoldPrice: null, unitCost: 40, quantity: 0 });
    expect(result.hasSale).toBe(false);
    expect(result.basePrice).toBe(80);
    expect(result.baseLabel).toContain('tabela');
    expect(result.margin).toBeCloseTo(50);
    expect(result.alert).toContain('Sem vendas');
  });

  it('sem custo cadastrado não calcula margem', () => {
    const result = analyzeProduct({ listPrice: 80, averageSoldPrice: 80, unitCost: null, quantity: 3 });
    expect(result.hasCost).toBe(false);
    expect(result.margin).toBeNull();
    expect(result.status).toBe('missing-cost');
  });

  it('usa o unit_cost da ficha vigente, não o objeto da ficha', () => {
    const versions = [{ product_id: 'p1', effective_from: '2026-01-01', unit_cost: 30 }];
    const cost = getEffectiveCost(versions, 'p1', '2026-02-01');
    const result = analyzeProduct({ listPrice: 60, averageSoldPrice: 60, unitCost: cost?.unit_cost, quantity: 1 });
    expect(result.hasCost).toBe(true);
    expect(result.margin).toBeCloseTo(50);
  });
});

describe('getResultStatus', () => {
  it('classifica lucro, prejuízo e zero', () => {
    expect(getResultStatus(100).status).toBe('positive');
    expect(getResultStatus(-50).status).toBe('negative');
    expect(getResultStatus(0).status).toBe('neutral');
  });
});
