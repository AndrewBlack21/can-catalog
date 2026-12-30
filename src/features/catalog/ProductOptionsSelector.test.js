import { describe, expect, it } from "vitest";
import { calculateOptionPrice, calculateSelectionTotal, getDefaultOption, getOptionPriceBreakdown } from "./ProductOptionsSelector.jsx";
import { afterEach, vi } from "vitest";
import { productWhatsAppUrl } from "../../utils/whatsapp.js";

describe("getDefaultOption", () => {
  it("opens with the individual option even when a kit is cheaper", () => {
    const options = [{ id: "kit", option_type: "kit", price: 6 }, { id: "single", option_type: "single", price: 8 }];
    expect(getDefaultOption(options).id).toBe("single");
  });
});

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
  it("calculates the test individual price for one and three pieces", () => {
    const single = { option_type: "single", price: 8 };
    expect(calculateSelectionTotal(single, 1)).toBe(8);
    expect(calculateSelectionTotal(single, 3)).toBe(24);
    expect(getOptionPriceBreakdown(single, 1)).toEqual({ baseTotal: 8, discountTotal: 0, total: 8 });
    expect(getOptionPriceBreakdown(single, 3)).toEqual({ baseTotal: 24, discountTotal: 0, total: 24 });
  });

  it("multiplies a variable single-piece kit by its selected piece quantity", () => {
    const kit = { option_type: "kit", price: 8, discount_type: "amount", discount_value: 2, product_option_items: [{ id: "piece-1", min_quantity: 0, max_quantity: 100 }] };
    expect(calculateSelectionTotal(kit, 1)).toBe(6);
    expect(calculateSelectionTotal(kit, 3)).toBe(18);
    expect(getOptionPriceBreakdown(kit, 1)).toEqual({ baseTotal: 8, discountTotal: 2, total: 6 });
    expect(getOptionPriceBreakdown(kit, 3)).toEqual({ baseTotal: 24, discountTotal: 6, total: 18 });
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


describe("productWhatsAppUrl", () => {
  afterEach(() => vi.unstubAllGlobals());

  it("includes quantity, name, color, base price, discount and total", () => {
    vi.stubGlobal("window", { location: { origin: "https://can.example" } });
    const product = { name: "Topo de Lápis Personalizado com Nome", slug: "topo-de-lapis" };
    const option = { name: "Avulso", option_type: "single", price: 8 };
    const url = productWhatsAppUrl(product, "", {
      option,
      quantity: 3,
      baseTotal: 24,
      discountTotal: 6,
      total: 18,
      items: {},
      customization: { nome: "Ana", cor: "Rosa" }
    });
    const message = new URL(url).searchParams.get("text");
    expect(message).toContain("Quantidade: 3");
    expect(message).toContain("Nome para personalizar: Ana");
    expect(message).toContain("Cor escolhida: Rosa");
    expect(message).toMatch(/Preço base: R\$\s*24,00/);
    expect(message).toMatch(/Desconto: R\$\s*6,00/);
    expect(message).toMatch(/Total: R\$\s*18,00/);
  });

  it("includes quantity and kit discount in the WhatsApp message", () => {
    vi.stubGlobal("window", { location: { origin: "https://can.example" } });
    const product = { name: "Topo de Lápis Personalizado com Nome", slug: "topo-de-lapis" };
    const option = { name: "Kit de Topo", option_type: "kit", price: 8, discount_type: "amount", discount_value: 2, product_option_items: [{ id: "piece-1" }] };
    const url = productWhatsAppUrl(product, "", {
      option, quantity: 3, baseTotal: 24, discountTotal: 6, total: 18,
      items: { "Topo": 3 }, customization: { nome: "Ana", cor: "Azul" }
    });
    const message = new URL(url).searchParams.get("text");
    expect(message).toContain("Quantidade: 3");
    expect(message).toMatch(/Preço base: R\$\s*24,00/);
    expect(message).toMatch(/Desconto: R\$\s*6,00/);
    expect(message).toMatch(/Total: R\$\s*18,00/);
    expect(message.match(/Nome para personalizar:/g)).toHaveLength(1);
    expect(message.match(/Cor escolhida:/g)).toHaveLength(1);
  });
});
