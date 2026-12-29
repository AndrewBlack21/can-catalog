import { describe, expect, it } from "vitest";
import { calculateOptionPrice } from "./ProductOptionsSelector.jsx";

describe("calculateOptionPrice", () => {
  it("keeps the fixed price when no discount is configured", () => {
    expect(calculateOptionPrice({ price: 50 })).toBe(50);
  });

  it("applies a percentage discount to the fixed option price", () => {
    expect(calculateOptionPrice({ price: 50, discount_type: "percent", discount_value: 10 })).toBe(45);
  });

  it("applies a fixed amount discount to the fixed option price", () => {
    expect(calculateOptionPrice({ price: 50, discount_type: "amount", discount_value: 5 })).toBe(45);
  });

  it("does not return a negative total", () => {
    expect(calculateOptionPrice({ price: 10, discount_type: "amount", discount_value: 10 })).toBe(0);
  });
});
