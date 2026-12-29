import { useMemo, useState } from "react";
import { Minus, Plus } from "lucide-react";
import { formatCurrency } from "../../utils/formatCurrency.js";

export function calculateOptionPrice(option) {
  const base = Number(option?.price || 0);
  const discount = Number(option?.discount_value || 0);
  const amount = option?.discount_type === "percent" ? base * discount / 100 : option?.discount_type === "amount" ? discount : 0;
  return Math.max(0, base - amount);
}

function isSelectionValid(option, quantities, customization) {
  const items = option?.product_option_items || [];
  const hasChosenPiece = items.some(item => Number(quantities[item.id] || 0) > 0);
  const quantitiesValid = items.every(item => { const quantity = Number(quantities[item.id] || 0); return quantity === 0 || quantity >= Number(item.min_quantity || 0); });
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
    setSelectedId(option.id); setQuantities(nextQuantities); setCustomization(nextCustomization);
    emit(option, nextQuantities, nextCustomization);
  }
  function updateQuantity(item, value) {
    const requested = Number(value) || 0;\n    const next = requested <= 0 ? 0 : Math.max(Number(item.min_quantity || 0), Math.min(Number(item.max_quantity || 1), requested));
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

  return <section className="product-options-selector">
    <strong className="product-options-title">Escolha uma opção</strong>
    <div className="product-option-choices">{options.map(option => <button type="button" key={option.id} className={selected.id === option.id ? "product-option-choice active" : "product-option-choice"} onClick={() => choose(option)} aria-pressed={selected.id === option.id}><span>{option.name}</span><strong>{formatCurrency(calculateOptionPrice(option))}</strong>{option.discount_type && <small>Desconto aplicado</small>}</button>)}</div>
    {(selected.product_option_items || []).length > 0 && <div className="product-option-pieces"><strong>Monte a composição</strong>{selected.product_option_items.map(item => <div className="product-option-piece" key={item.id}><span>{item.name}<small>Limite: {item.min_quantity} a {item.max_quantity}</small></span><div><button type="button" aria-label={"Diminuir " + item.name} onClick={() => updateQuantity(item, (quantities[item.id] || 0) - 1)}><Minus size={15}/></button><output>{quantities[item.id] || 0}</output><button type="button" aria-label={"Aumentar " + item.name} onClick={() => updateQuantity(item, (quantities[item.id] || 0) + 1)}><Plus size={15}/></button></div></div>)}</div>}
    {(selected.customization_fields || []).length > 0 && <div className="product-option-customization"><strong>Personalização do kit</strong>{selected.customization_fields.map(field => <label key={field.key}>{field.label}{field.type === "textarea" ? <textarea required={!!field.required} value={customization[field.key] || ""} onChange={e => updateCustomization(field.key, e.target.value)}/> : <input required={!!field.required} value={customization[field.key] || ""} onChange={e => updateCustomization(field.key, e.target.value)}/>}</label>)}</div>}
    {selected.option_type === "kit" && !valid && <small className="product-option-validation">Selecione ao menos uma peça e preencha os campos obrigatórios.</small>}
    <div className="product-option-total"><span>Total da opção</span><strong>{formatCurrency(total)}</strong></div>
  </section>;
}
