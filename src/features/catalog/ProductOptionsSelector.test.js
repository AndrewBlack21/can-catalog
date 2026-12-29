import { describe, expect, it } from "vitest";
import { calculateOptionPrice, calculateSelectionTotal, getOptionPriceBreakdown } from "./ProductOptionsSelector.jsx";

describe("calculateOptionPrice", () => {
  it("keeps the fixed price when no discount is configured", () => {
    expect(calculateOptionPrice({ price: 50 })).toBe(50);
  });

  it("applies a percentage discount to the option unit price", () => {
    expect(calculateOptionPrice({ price: 50, discount_type: "percent", discount_value: 10 })).toBe(45);
  });

  it("applies a fixed amount discount to the option unit price", () => {
    expect(calculateOptionPrice({ price: 50, discount_type: "amount", discount_value: 5 })).toBe(45);
  });

  it("does not return a negative price", () => {
    expect(calculateOptionPrice({ price: 10, discount_type: "amount", discount_value: 10 })).toBe(0);
  });
});

describe("calculateSelectionTotal", () => {
  it("multiplies an individual unit price by the selected quantity", () => {
    expect(calculateSelectionTotal({ option_type: "single", price: 6 }, 3)).toBe(18);
    expect(calculateSelectionTotal({ option_type: "single", price: 6 }, 10)).toBe(60);
  });

  it("multiplies a variable single-piece kit by its selected piece quantity", () => {
    const kit = { option_type: "kit", price: 8, discount_type: "amount", discount_value: 2, product_option_items: [{ id: "piece-1", min_quantity: 0, max_quantity: 100 }] };
    expect(calculateSelectionTotal(kit, 3)).toBe(18);
    expect(calculateSelectionTotal(kit, 10)).toBe(60);
  });

  it("keeps a multi-piece kit at its fixed option price", () => {
    const kit = { option_type: "kit", price: 50, discount_type: "percent", discount_value: 10, product_option_items: [{ id: "a" }, { id: "b" }] };
    expect(calculateSelectionTotal(kit, 3)).toBe(45);
    expect(calculateSelectionTotal(kit, 10)).toBe(45);
  });

  it("uses the fixed quantity for a closed kit", () => {
    const kit = { option_type: "kit", price: 6, product_option_items: [{ id: "piece-1", min_quantity: 10, max_quantity: 10 }] };
    expect(calculateSelectionTotal(kit, 10)).toBe(60);
  });
});

describe("getOptionPriceBreakdown", () => {
  it("shows base, discount and final totals for a variable kit", () => {
    const kit = { option_type: "kit", price: 8, discount_type: "amount", discount_value: 2, product_option_items: [{ id: "piece-1", min_quantity: 0, max_quantity: 100 }] };
    expect(getOptionPriceBreakdown(kit, 3)).toEqual({ baseTotal: 24, discountTotal: 6, total: 18 });
    expect(getOptionPriceBreakdown(kit, 10)).toEqual({ baseTotal: 80, discountTotal: 20, total: 60 });
  });
});
