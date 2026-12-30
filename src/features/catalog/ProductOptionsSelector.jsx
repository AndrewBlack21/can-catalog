import { useEffect, useMemo, useState } from "react";
import { Check, Minus, Plus, Sparkles } from "lucide-react";
import { formatCurrency } from "../../utils/formatCurrency.js";

export function getDefaultOption(options = []) {
  return options.find(option => option.option_type === "single") || options[0] || null;
}

export function calculateOptionPrice(option) {
  const base = Number(option?.price || 0);
  const discount = Number(option?.discount_value || 0);
  const amount = option?.discount_type === "percent" ? base * discount / 100 : option?.discount_type === "amount" ? discount : 0;
  return Math.max(0, base - amount);
}

export function calculateSelectionTotal(option, quantity = 1) {
  const discountedPrice = calculateOptionPrice(option);
  const hasSingleVariablePiece = option?.option_type === "kit" && (option?.product_option_items || []).length === 1;
  return option?.option_type === "single" || hasSingleVariablePiece ? discountedPrice * Math.max(0, Number(quantity) || 0) : discountedPrice;
}

export function getOptionPriceBreakdown(option, quantity = 1) {
  const unitBase = Math.max(0, Number(option?.price || 0));
  const hasSingleVariablePiece = option?.option_type === "kit" && (option?.product_option_items || []).length === 1;
  const count = option?.option_type === "single" ? Math.max(1, Number(quantity) || 1) : hasSingleVariablePiece ? Math.max(0, Number(quantity) || 0) : 1;
  const baseTotal = unitBase * count;
  const total = calculateSelectionTotal(option, count);
  return { baseTotal, discountTotal: Math.max(0, baseTotal - total), total };
}

function getDiscountLabel(option) {
  const value = Number(option?.discount_value || 0);
  if (!option?.discount_type || value <= 0) return null;
  return option.discount_type === "percent" ? `${value}% OFF` : `-${formatCurrency(value)}`;
}

function colorValue(value) {
  const colors = { vermelho:"#dc2626", red:"#dc2626", azul:"#2563eb", blue:"#2563eb", verde:"#16a34a", green:"#16a34a", amarelo:"#eab308", yellow:"#eab308", rosa:"#ec4899", pink:"#ec4899", roxo:"#9333ea", purple:"#9333ea", laranja:"#f97316", orange:"#f97316", preto:"#171717", black:"#171717", branco:"#ffffff", white:"#ffffff", cinza:"#9ca3af", gray:"#9ca3af", grey:"#9ca3af", marrom:"#92400e", brown:"#92400e" };
  return colors[String(value || "").trim().toLowerCase()] || value;
}

function initialQuantities(option) {
  return Object.fromEntries((option?.product_option_items || []).map(item => [item.id, Math.max(Number(item.min_quantity || 0), 1)]));
}

function isSelectionValid(option, quantities, customization, quantity, name, color, customizationEnabled) {
  const items = option?.product_option_items || [];
  const hasChosenPiece = items.some(item => Number(quantities[item.id] || 0) > 0);
  const quantitiesValid = items.every(item => {
    const value = Number(quantities[item.id] || 0);
    return value >= Number(item.min_quantity || 0) && value <= Number(item.max_quantity ?? 1);
  });
  const requiredFieldsValid = (option?.customization_fields || [])
    .filter(field => field.required)
    .every(field => String(customization[field.key] || "").trim().length > 0);
  return (option?.option_type !== "kit" || (hasChosenPiece && quantitiesValid)) &&
    Number(quantity) >= 1 && requiredFieldsValid &&
    (!customizationEnabled || (String(name || "").trim().length > 0 && (!color || String(color).trim().length > 0)));
}

export default function ProductOptionsSelector({ options, onChange, availableColors = [], customizationEnabled = false }) {
  const defaultOption = getDefaultOption(options);
  const [selectedId, setSelectedId] = useState(defaultOption?.id || "");
  const [quantities, setQuantities] = useState(() => initialQuantities(defaultOption));
  const [quantity, setQuantity] = useState(1);
  const [customization, setCustomization] = useState({});
  const [name, setName] = useState("");
  const [color, setColor] = useState(availableColors[0] || "");
  const selected = options.find(option => option.id === selectedId) || options[0];
  const effectiveQuantity = selected?.option_type === "kit" && (selected.product_option_items || []).length === 1
    ? Number(quantities[selected.product_option_items[0].id] || 0)
    : quantity;
  const breakdown = useMemo(() => selected ? getOptionPriceBreakdown(selected, effectiveQuantity) : { baseTotal: 0, discountTotal: 0, total: 0 }, [selected, effectiveQuantity]);
  const valid = selected && isSelectionValid(selected, quantities, customization, quantity, name, color, customizationEnabled);

  function emit(option, nextQuantities, nextCustomization, nextQuantity, nextName, nextColor) {
    const effectiveCount = option.option_type === "kit" && (option.product_option_items || []).length === 1
      ? Number(nextQuantities[option.product_option_items[0].id] || 0)
      : nextQuantity;
    const price = getOptionPriceBreakdown(option, effectiveCount);
    onChange({
      option,
      items: Object.fromEntries((option.product_option_items || []).map(item => [item.name, nextQuantities[item.id] || 0])),
      customization: { ...nextCustomization, ...(customizationEnabled ? { nome: nextName } : {}), ...(availableColors.length ? { cor: nextColor } : {}) },
      quantity: effectiveCount,
      baseTotal: price.baseTotal,
      discountTotal: price.discountTotal,
      total: price.total,
      isValid: isSelectionValid(option, nextQuantities, nextCustomization, nextQuantity, nextName, nextColor, customizationEnabled)
    });
  }

  useEffect(() => {
    if (selected) emit(selected, quantities, customization, quantity, name, color);
  // Initial state is emitted once when the option or product changes.
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [selectedId]);

  function choose(option) {
    const nextQuantities = initialQuantities(option);
    const nextQuantity = 1;
    const nextCustomization = {};
    setSelectedId(option.id);
    setQuantities(nextQuantities);
    setQuantity(nextQuantity);
    setCustomization(nextCustomization);
    emit(option, nextQuantities, nextCustomization, nextQuantity, name, color);
  }

  function updateQuantity(item, value) {
    const nextValue = Math.max(Number(item.min_quantity || 0), Math.min(Number(item.max_quantity ?? 1), Number(value) || 0));
    const next = { ...quantities, [item.id]: nextValue };
    setQuantities(next);
    emit(selected, next, customization, quantity, name, color);
  }

  function updateCustomization(key, value) {
    const next = { ...customization, [key]: value };
    setCustomization(next);
    emit(selected, quantities, next, quantity, name, color);
  }

  function updateUnitQuantity(value) {
    const next = Math.max(1, Math.min(999, Number(value) || 1));
    setQuantity(next);
    emit(selected, quantities, customization, next, name, color);
  }

  function updateName(value) { setName(value); emit(selected, quantities, customization, quantity, value, color); }
  function updateColor(value) { setColor(value); emit(selected, quantities, customization, quantity, name, value); }

  if (!selected) return null;

  return (
    <section className="product-options-selector" aria-labelledby="product-options-heading">
      <div className="product-options-heading">
        <div>
          <span className="product-options-kicker">ENCONTRE SUA COMBINAÇÃO</span>
          <strong className="product-options-title" id="product-options-heading">Escolha como quer pedir</strong>
        </div>
        <span className="product-options-hint">Compare as opções e selecione uma</span>
      </div>

      <div className="product-option-choices" role="group" aria-label="Opções de compra">
        {options.map(option => {
          const active = selected.id === option.id;
          const isSinglePieceKit = option.option_type === "kit" && (option.product_option_items || []).length === 1;
          const defaultCount = isSinglePieceKit ? Math.max(1, Number(option.product_option_items[0].min_quantity || 0)) : 1;
          const price = calculateSelectionTotal(option, defaultCount);
          const discountLabel = getDiscountLabel(option);
          const pieceCount = (option.product_option_items || []).length;
          return (
            <button type="button" key={option.id} className={active ? "product-option-choice active" : "product-option-choice"} onClick={() => choose(option)} aria-pressed={active}>
              {active && <span className="product-option-selected"><Check size={12}/> Selecionado</span>}
              {!active && discountLabel && <span className="product-option-discount">{discountLabel}</span>}
              <span className="product-option-plan-name">{option.name}</span>
              <strong className="product-option-plan-price">{formatCurrency(price)}</strong>
              <span className="product-option-plan-meta">{option.option_type === "kit" ? `${pieceCount || "Kit"} ${pieceCount === 1 ? "tipo de peça" : "tipos de peças"} · preço do kit` : "Preço por unidade"}</span>
              {active && <span className="product-option-plan-action"><Check size={14}/> Opção escolhida</span>}
              {discountLabel && active && <span className="product-option-plan-savings"><Sparkles size={12}/> Desconto de {discountLabel}</span>}
            </button>
          );
        })}
      </div>

      {selected.option_type === "single" && <div className="product-option-pieces product-option-unit-quantity">
        <div className="product-option-section-heading"><div><strong>Quantidade</strong><small>Preço por unidade × quantidade</small></div></div>
        <div className="product-option-piece"><span>Unidades</span><div className="product-option-stepper">
          <button type="button" aria-label="Diminuir quantidade" disabled={quantity <= 1} onClick={() => updateUnitQuantity(quantity - 1)}><Minus size={15}/></button>
          <output aria-live="polite">{quantity}</output>
          <button type="button" aria-label="Aumentar quantidade" disabled={quantity >= 999} onClick={() => updateUnitQuantity(quantity + 1)}><Plus size={15}/></button>
        </div></div>
      </div>}

      {(selected.product_option_items || []).length > 0 && <div className="product-option-pieces">
        <div className="product-option-section-heading"><div><strong>Composição do kit</strong><small>As quantidades seguem os limites definidos para este kit</small></div><span>{selected.product_option_items.length} {selected.product_option_items.length === 1 ? "opção" : "opções"}</span></div>
        {selected.product_option_items.map(item => {
          const current = Number(quantities[item.id] || 0);
          const fixed = Number(item.min_quantity || 0) === Number(item.max_quantity ?? 1);
          return <div className="product-option-piece" key={item.id}>
            <span>{item.name}<small>{fixed ? `Quantidade fixa: ${item.min_quantity}` : `Quantidade: ${item.min_quantity} a ${item.max_quantity}`}</small></span>
            <div className="product-option-stepper">
              <button type="button" aria-label={"Diminuir " + item.name} disabled={fixed || current <= Number(item.min_quantity || 0)} onClick={() => updateQuantity(item, current - 1)}><Minus size={15}/></button>
              <output aria-live="polite">{current}</output>
              <button type="button" aria-label={"Aumentar " + item.name} disabled={fixed || current >= Number(item.max_quantity ?? 1)} onClick={() => updateQuantity(item, current + 1)}><Plus size={15}/></button>
            </div>
          </div>;
        })}
      </div>}

      {(customizationEnabled || availableColors.length > 0) && <div className="product-option-customization product-option-personalization">
        <strong>Personalize seu pedido</strong>
        {customizationEnabled && <label>Nome para personalizar<input value={name} onChange={event => updateName(event.target.value)} placeholder="Digite o nome"/></label>}
        {availableColors.length > 0 && <div className="product-option-color-picker"><span>Escolha a cor</span><div role="group" aria-label="Cores disponíveis">
          {availableColors.map(value => <button key={value} type="button" className={color === value ? "selected" : ""} aria-pressed={color === value} onClick={() => updateColor(value)}><span className="product-option-color-swatch" style={{ backgroundColor: colorValue(value) }} aria-hidden="true" />{value}</button>)}
        </div></div>}
      </div>}

      {(selected.customization_fields || []).length > 0 && <div className="product-option-customization">
        <strong>Personalização adicional</strong>
        {selected.customization_fields.map(field => <label key={field.key}>{field.label}{field.type === "textarea"
          ? <textarea required={!!field.required} value={customization[field.key] || ""} onChange={event => updateCustomization(field.key, event.target.value)}/>
          : <input required={!!field.required} value={customization[field.key] || ""} onChange={event => updateCustomization(field.key, event.target.value)}/>}</label>)}
      </div>}

      {selected.option_type === "kit" && !valid && <small className="product-option-validation">Confira a composição e preencha os campos obrigatórios.</small>}
      <div className="product-option-total-breakdown">
        <div><span>Valor base</span><strong>{formatCurrency(breakdown.baseTotal)}</strong></div>
        {breakdown.discountTotal > 0 && <div><span>Desconto</span><strong>− {formatCurrency(breakdown.discountTotal)}</strong></div>}
        <div className="product-option-total"><span><small>TOTAL</small>Total</span><strong>{formatCurrency(breakdown.total)}</strong></div>
      </div>
    </section>
  );
}
