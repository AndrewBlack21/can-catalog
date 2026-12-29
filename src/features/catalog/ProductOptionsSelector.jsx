import { useMemo, useState } from "react";
import { Check, Minus, Plus, Sparkles } from "lucide-react";
import { formatCurrency } from "../../utils/formatCurrency.js";

export function calculateOptionPrice(option) {
  const base = Number(option?.price || 0);
  const discount = Number(option?.discount_value || 0);
  const amount = option?.discount_type === "percent" ? base * discount / 100 : option?.discount_type === "amount" ? discount : 0;
  return Math.max(0, base - amount);
}

function getDiscountLabel(option) {
  const value = Number(option?.discount_value || 0);
  if (!option?.discount_type || value <= 0) return null;
  return option.discount_type === "percent" ? `${value}% OFF` : `-${formatCurrency(value)}`;
}

function isSelectionValid(option, quantities, customization) {
  const items = option?.product_option_items || [];
  const hasChosenPiece = items.some(item => Number(quantities[item.id] || 0) > 0);
  const quantitiesValid = items.every(item => {
    const quantity = Number(quantities[item.id] || 0);
    return quantity === 0 || (quantity >= Number(item.min_quantity || 0) && quantity <= Number(item.max_quantity || 1));
  });
  const requiredFieldsValid = (option?.customization_fields || [])
    .filter(field => field.required)
    .every(field => String(customization[field.key] || "").trim().length > 0);
  return (option?.option_type !== "kit" || (hasChosenPiece && quantitiesValid)) && requiredFieldsValid;
}

export default function ProductOptionsSelector({ options, onChange }) {
  const [selectedId, setSelectedId] = useState(options[0]?.id || "");
  const [quantities, setQuantities] = useState({});
  const [customization, setCustomization] = useState({});
  const selected = options.find(option => option.id === selectedId) || options[0];
  const total = useMemo(() => selected ? calculateOptionPrice(selected) : 0, [selected]);

  function emit(option, nextQuantities, nextCustomization) {
    onChange({
      option,
      items: Object.fromEntries((option.product_option_items || []).map(item => [item.name, nextQuantities[item.id] || 0])),
      customization: nextCustomization,
      total: calculateOptionPrice(option),
      isValid: isSelectionValid(option, nextQuantities, nextCustomization)
    });
  }

  function choose(option) {
    const nextQuantities = {};
    const nextCustomization = {};
    setSelectedId(option.id);
    setQuantities(nextQuantities);
    setCustomization(nextCustomization);
    emit(option, nextQuantities, nextCustomization);
  }

  function updateQuantity(item, value) {
    const requested = Number(value) || 0;
    const next = requested <= 0 ? 0 : Math.max(Number(item.min_quantity || 0), Math.min(Number(item.max_quantity || 1), requested));
    const nextQuantities = { ...quantities, [item.id]: next };
    setQuantities(nextQuantities);
    emit(selected, nextQuantities, customization);
  }

  function updateCustomization(key, value) {
    const next = { ...customization, [key]: value };
    setCustomization(next);
    emit(selected, quantities, next);
  }

  if (!selected) return null;
  const valid = isSelectionValid(selected, quantities, customization);

  return (
    <section className="product-options-selector" aria-labelledby="product-options-heading">
      <div className="product-options-heading">
        <div>
          <span className="product-options-kicker">ENCONTRE SUA COMBINAÇÃO</span>
          <strong className="product-options-title" id="product-options-heading">Escolha seu plano</strong>
        </div>
        <span className="product-options-hint">Selecione uma opção para continuar</span>
      </div>

      <div className="product-option-choices" role="group" aria-label="Planos disponíveis">
        {options.map((option, index) => {
          const active = selected.id === option.id;
          const price = calculateOptionPrice(option);
          const discountLabel = getDiscountLabel(option);
          const pieceCount = (option.product_option_items || []).length;
          return (
            <button
              type="button"
              key={option.id}
              className={active ? "product-option-choice active" : "product-option-choice"}
              onClick={() => choose(option)}
              aria-pressed={active}
            >
              {active && <span className="product-option-selected"><Check size={12}/> Selecionado</span>}
              {!active && discountLabel && <span className="product-option-discount">{discountLabel}</span>}
              <span className="product-option-plan-name">{option.name}</span>
              <strong className="product-option-plan-price">{formatCurrency(price)}</strong>
              <span className="product-option-plan-meta">
                {option.option_type === "kit" ? `${pieceCount || "Kit"} ${pieceCount === 1 ? "tipo de peça" : "tipos de peças"}` : "Compra individual"}
              </span>
              {active && <span className="product-option-plan-action"><Check size={14}/> Plano escolhido</span>}
              {discountLabel && active && <span className="product-option-plan-savings"><Sparkles size={12}/> Desconto de {discountLabel}</span>}
            </button>
          );
        })}
      </div>

      {(selected.product_option_items || []).length > 0 && (
        <div className="product-option-pieces">
          <div className="product-option-section-heading">
            <div><strong>Monte a composição</strong><small>Escolha as quantidades de cada peça</small></div>
            <span>{selected.product_option_items.length} opções</span>
          </div>
          {selected.product_option_items.map(item => (
            <div className="product-option-piece" key={item.id}>
              <span>{item.name}<small>Quantidade permitida: {item.min_quantity} a {item.max_quantity}</small></span>
              <div className="product-option-stepper">
                <button type="button" aria-label={"Diminuir " + item.name} disabled={!(quantities[item.id] || 0)} onClick={() => updateQuantity(item, (quantities[item.id] || 0) - 1)}><Minus size={15}/></button>
                <output aria-live="polite">{quantities[item.id] || 0}</output>
                <button type="button" aria-label={"Aumentar " + item.name} disabled={(quantities[item.id] || 0) >= Number(item.max_quantity || 1)} onClick={() => updateQuantity(item, (quantities[item.id] || 0) + 1)}><Plus size={15}/></button>
              </div>
            </div>
          ))}
        </div>
      )}

      {(selected.customization_fields || []).length > 0 && (
        <div className="product-option-customization">
          <strong>Personalização do kit</strong>
          {selected.customization_fields.map(field => (
            <label key={field.key}>{field.label}{field.type === "textarea"
              ? <textarea required={!!field.required} value={customization[field.key] || ""} onChange={e => updateCustomization(field.key, e.target.value)}/>
              : <input required={!!field.required} value={customization[field.key] || ""} onChange={e => updateCustomization(field.key, e.target.value)}/>}</label>
          ))}
        </div>
      )}

      {selected.option_type === "kit" && !valid && <small className="product-option-validation">Selecione ao menos uma peça e preencha os campos obrigatórios.</small>}
      <div className="product-option-total"><span><small>VALOR DO PLANO</small>Total da opção</span><strong>{formatCurrency(total)}</strong></div>
    </section>
  );
}
