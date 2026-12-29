import { useMemo, useState } from "react";
import { Minus, Plus } from "lucide-react";
import { formatCurrency } from "../../utils/formatCurrency.js";

export function calculateOptionPrice(option) {
  const base = Number(option?.price || 0);
  const discount = Number(option?.discount_value || 0);
  const amount = option?.discount_type === "percent" ? base * discount / 100 : option?.discount_type === "amount" ? discount : 0;
  return Math.max(0, base - amount);
}

export default function ProductOptionsSelector({ options, onChange }) {
  const [selectedId, setSelectedId] = useState(options[0]?.id || "");
  const [quantities, setQuantities] = useState({});
  const [customization, setCustomization] = useState({});
  const selected = options.find(option => option.id === selectedId) || options[0];
  const total = useMemo(() => selected ? calculateOptionPrice(selected) : 0, [selected]);
  function choose(option) { setSelectedId(option.id); setQuantities({}); setCustomization({}); onChange({ option, items: {}, customization: {}, total: calculateOptionPrice(option) }); }
  function updateQuantity(item, value) {
    const next = Math.max(Number(item.min_quantity || 0), Math.min(Number(item.max_quantity || 1), Number(value) || 0));
    const nextQuantities = { ...quantities, [item.id]: next };
    setQuantities(nextQuantities);
    onChange({ option: selected, items: Object.fromEntries((selected.product_option_items || []).map(row => [row.name, nextQuantities[row.id] || 0])), customization, total });
  }
  function updateCustomization(key, value) {
    const next = { ...customization, [key]: value }; setCustomization(next);
    onChange({ option: selected, items: Object.fromEntries((selected.product_option_items || []).map(row => [row.name, quantities[row.id] || 0])), customization: next, total });
  }
  if (!selected) return null;
  return <section className="product-options-selector">
    <strong className="product-options-title">Escolha uma opção</strong>
    <div className="product-option-choices">{options.map(option => <button type="button" key={option.id} className={selected.id === option.id ? "product-option-choice active" : "product-option-choice"} onClick={() => choose(option)} aria-pressed={selected.id === option.id}><span>{option.name}</span><strong>{formatCurrency(calculateOptionPrice(option))}</strong>{option.discount_type && <small>Desconto aplicado</small>}</button>)}</div>
    {(selected.product_option_items || []).length > 0 && <div className="product-option-pieces"><strong>Monte a composição</strong>{selected.product_option_items.map(item => <div className="product-option-piece" key={item.id}><span>{item.name}<small>Limite: {item.min_quantity} a {item.max_quantity}</small></span><div><button type="button" aria-label={"Diminuir " + item.name} onClick={() => updateQuantity(item, (quantities[item.id] || 0) - 1)}><Minus size={15}/></button><output>{quantities[item.id] || 0}</output><button type="button" aria-label={"Aumentar " + item.name} onClick={() => updateQuantity(item, (quantities[item.id] || 0) + 1)}><Plus size={15}/></button></div></div>)}</div>}
    {(selected.customization_fields || []).length > 0 && <div className="product-option-customization"><strong>Personalização do kit</strong>{selected.customization_fields.map(field => <label key={field.key}>{field.label}{field.type === "textarea" ? <textarea required={!!field.required} value={customization[field.key] || ""} onChange={e => updateCustomization(field.key, e.target.value)}/> : <input required={!!field.required} value={customization[field.key] || ""} onChange={e => updateCustomization(field.key, e.target.value)}/>}</label>)}</div>}
    <div className="product-option-total"><span>Total da opção</span><strong>{formatCurrency(total)}</strong></div>
  </section>;
}
