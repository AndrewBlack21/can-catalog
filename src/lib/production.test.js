import { describe, expect, it } from 'vitest';
import { calculateProductionUnitCost } from './production.js';

describe('calculateProductionUnitCost', () => {
  const fixture = {
    details: { filament_weight_g: 100, print_time_hours: 2, print_time_minutes: 30 },
    profile: { waste_percent: 10, labor_minutes: 15, labor_hour_cost: 20, packaging_cost: 1, glue_cost: 0.5, other_cost: 0.25 },
    printer: { power_watts: 100, kwh_price: 1, machine_hour_cost: 2 },
    filament: { spool_weight_g: 1000, spool_price: 80 },
  };

  it('calculates per-unit material, energy, machine and additional costs', () => {
    const result = calculateProductionUnitCost(fixture);
    expect(result.filamentWeight).toBe(100);
    expect(result.printMinutes).toBe(150);
    expect(result.gramsWithWaste).toBeCloseTo(110);
    expect(result.costs.filament).toBeCloseTo(8.8);
    expect(result.costs.energy).toBeCloseTo(0.25);
    expect(result.costs.machine).toBeCloseTo(5);
    expect(result.costs.labor).toBeCloseTo(5);
    expect(result.unitCost).toBeCloseTo(20.55);
  });

  it('returns null when the product has no complete print details', () => {
    expect(calculateProductionUnitCost({ ...fixture, details: { filament_weight_g: null } })).toBeNull();
  });
});
