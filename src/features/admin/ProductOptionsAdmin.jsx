import { useEffect, useState } from "react";
import { Plus, Save, Trash2, X } from "lucide-react";
import { supabase } from "../../lib/supabase.js";
import { formatCurrency } from "../../utils/formatCurrency.js";

const emptyOption = { name: "", option_type: "single", price: "", discount_type: "", discount_value: "", customization_fields: "[]" };
const emptyItem = { name: "", min_quantity: "0", max_quantity: "1" };

export default function ProductOptionsAdmin({ productId, disabled = false }) {
  const [options, setOptions] = useState([]);
  const [form, setForm] = useState(emptyOption);
  const [items, setItems] = useState([{ ...emptyItem }]);
  const [editingId, setEditingId] = useState(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");

  async function loadOptions() {
    const { data, error: loadError } = await supabase.from("product_options")
      .select("id,name,option_type,price,discount_type,discount_value,customization_fields,active,sort_order,product_option_items(id,name,min_quantity,max_quantity,sort_order)")
      .eq("product_id", productId).order("sort_order");
    if (loadError) setError("Não foi possível carregar as opções: " + loadError.message);
    else setOptions(data || []);
  }
  useEffect(() => { if (productId) void loadOptions(); }, [productId]);

  function reset() { setForm(emptyOption); setItems([{ ...emptyItem }]); setEditingId(null); setError(""); }
  function edit(option) {
    setEditingId(option.id);
    setForm({
      name: option.name, option_type: option.option_type, price: String(option.price),
      discount_type: option.discount_type || "", discount_value: option.discount_value == null ? "" : String(option.discount_value),
      customization_fields: JSON.stringify(option.customization_fields || [], null, 2)
    });
    setItems((option.product_option_items || []).map(item => ({
      id: item.id, name: item.name, min_quantity: String(item.min_quantity), max_quantity: String(item.max_quantity)
    })).concat((option.product_option_items || []).length ? [] : [{ ...emptyItem }]));
    setError("");
  }
  async function save(event) {
    event.preventDefault();
    const price = Number(form.price);
    const discount = form.discount_value === "" ? null : Number(form.discount_value);
    let fields;
    try { fields = JSON.parse(form.customization_fields || "[]"); }
    catch { setError("Os campos de personalização precisam estar em JSON válido."); return; }
    if (!form.name.trim() || !Number.isFinite(price) || price < 0) { setError("Informe o nome e um preço válido."); return; }
    if (!Array.isArray(fields)) { setError("A personalização deve ser uma lista JSON."); return; }
    if (form.discount_type && (!Number.isFinite(discount) || discount < 0 || (form.discount_type === "percent" && discount > 100) || (form.discount_type === "amount" && discount > price))) {
      setError("Confira o desconto: percentual até 100% ou valor até o preço da opção."); return;
    }
    const cleanItems = (form.option_type === "kit" ? items : []).filter(item => item.name.trim()).map((item, index) => ({
      name: item.name.trim(), min_quantity: Number(item.min_quantity), max_quantity: Number(item.max_quantity), sort_order: index
    }));
    if (form.option_type === "kit" && !cleanItems.length) { setError("Cadastre pelo menos uma peça para o kit."); return; }
    if (cleanItems.some(item => !Number.isInteger(item.min_quantity) || !Number.isInteger(item.max_quantity) || item.min_quantity < 0 || item.max_quantity < item.min_quantity)) {
      setError("Revise os limites de quantidade das peças."); return;
    }
    setBusy(true); setError("");
    try {
      const payload = {
        product_id: productId, name: form.name.trim(), option_type: form.option_type, price,
        discount_type: form.discount_type || null, discount_value: form.discount_type ? discount : null,
        customization_fields: fields, active: true, sort_order: editingId ? (options.find(item => item.id === editingId)?.sort_order || 0) : options.length
      };
      const result = editingId
        ? await supabase.from("product_options").update(payload).eq("id", editingId).select("id").single()
        : await supabase.from("product_options").insert(payload).select("id").single();
      if (result.error || !result.data) throw new Error(result.error?.message || "Não foi possível salvar a opção.");
      const optionId = result.data.id;
      const { error: deleteError } = await supabase.from("product_option_items").delete().eq("option_id", optionId);
      if (deleteError) throw deleteError;
      if (cleanItems.length) {
        const { error: insertError } = await supabase.from("product_option_items").insert(cleanItems.map(item => ({ ...item, option_id: optionId })));
        if (insertError) throw insertError;
      }
      await loadOptions(); reset();
    } catch (saveError) { setError("Falha ao salvar a opção: " + saveError.message); }
    finally { setBusy(false); }
  }
  async function remove(option) {
    if (!window.confirm('Remover a opção "' + option.name + '"?')) return;
    setBusy(true); setError("");
    const { error: deleteError } = await supabase.from("product_options").delete().eq("id", option.id);
    if (deleteError) setError("Não foi possível remover: " + deleteError.message);
    else { if (editingId === option.id) reset(); await loadOptions(); }
    setBusy(false);
  }
  return <section className="admin-product-options">
    <div className="admin-section-heading"><div><h3>Opções de venda e kits</h3><p>Preço fixo por opção. A composição das peças não altera o preço-base.</p></div></div>
    {options.map(option => <article className="admin-option-row" key={option.id}>
      <div><strong>{option.name}</strong><small>{option.option_type === "kit" ? "Kit" : "Avulso"} · {formatCurrency(option.price)}{option.discount_type ? " · desconto configurado" : ""} · {(option.product_option_items || []).length} peça(s)</small></div>
      <div><button type="button" className="button button-outline" onClick={() => edit(option)} disabled={busy}>Editar</button><button type="button" className="admin-delete-button" onClick={() => remove(option)} disabled={busy} aria-label={"Remover " + option.name}><Trash2 size={15}/></button></div>
    </article>)}
    <form className="admin-option-form" onSubmit={save}>
      <h4>{editingId ? "Editar opção" : "Adicionar opção"}</h4>
      <div className="admin-form-grid">
        <label>Nome<input required maxLength={100} value={form.name} onChange={e => setForm({ ...form, name: e.target.value })} placeholder="Ex.: Kit com 4"/></label>
        <label>Tipo<select value={form.option_type} onChange={e => setForm({ ...form, option_type: e.target.value })}><option value="single">Avulso</option><option value="kit">Kit</option></select></label>
        <label>Preço fixo (R$)<input type="number" min="0" step="0.01" required value={form.price} onChange={e => setForm({ ...form, price: e.target.value })}/></label>
        <label>Tipo de desconto<select value={form.discount_type} onChange={e => setForm({ ...form, discount_type: e.target.value, discount_value: e.target.value ? form.discount_value : "" })}><option value="">Sem desconto</option><option value="percent">Percentual (%)</option><option value="amount">Valor (R$)</option></select></label>
        {form.discount_type && <label>Desconto<input type="number" min="0" step="0.01" value={form.discount_value} onChange={e => setForm({ ...form, discount_value: e.target.value })}/></label>}
      </div>
      {form.option_type === "kit" && <div className="admin-option-items"><strong>Peças disponíveis no kit</strong>{items.map((item, index) => <div className="admin-option-item-fields" key={index}>
        <input aria-label={"Nome da peça " + (index + 1)} value={item.name} onChange={e => setItems(current => current.map((value, i) => i === index ? { ...value, name: e.target.value } : value))} placeholder="Nome da peça"/>
        <input aria-label="Quantidade mínima" type="number" min="0" value={item.min_quantity} onChange={e => setItems(current => current.map((value, i) => i === index ? { ...value, min_quantity: e.target.value } : value))}/>
        <input aria-label="Quantidade máxima" type="number" min="0" value={item.max_quantity} onChange={e => setItems(current => current.map((value, i) => i === index ? { ...value, max_quantity: e.target.value } : value))}/>
        <button type="button" className="admin-delete-button" onClick={() => setItems(current => current.filter((_, i) => i !== index))} aria-label="Remover peça"><X size={14}/></button>
      </div>)}<button type="button" className="button button-outline" onClick={() => setItems(current => [...current, { ...emptyItem }])}><Plus size={15}/> Adicionar peça</button></div>}
      <label>Campos de personalização do kit (JSON)<textarea rows="4" value={form.customization_fields} onChange={e => setForm({ ...form, customization_fields: e.target.value })} placeholder='[{"key":"nome","label":"Nome para personalizar","type":"text","required":true}]'/><small>Use uma lista JSON. Exemplo: <code>{'[{"key":"nome","label":"Nome","type":"text","required":true}]'}</code></small></label>
      {error && <p className="form-error" role="alert">{error}</p>}
      <div className="admin-form-actions"><button className="button button-dark" disabled={busy || disabled}><Save size={15}/>{busy ? "Salvando..." : "Salvar opção"}</button>{editingId && <button type="button" className="button button-outline" onClick={reset} disabled={busy}><X size={15}/> Cancelar</button>}</div>
    </form>
  </section>;
}
