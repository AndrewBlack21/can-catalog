import { useEffect, useState } from "react";
import { Check, ChevronLeft, ChevronRight, Plus, Save, Trash2, X } from "lucide-react";
import { supabase } from "../../lib/supabase.js";
import { formatCurrency } from "../../utils/formatCurrency.js";

const emptyOption = { name: "", option_type: "single", price: "", discount_type: "", discount_value: "" };
const emptyItem = { name: "", min_quantity: "0", max_quantity: "1" };
const emptyField = { label: "", type: "text", required: false };
const steps = ["Opção", "Composição", "Benefícios", "Revisão"];

function fieldKey(label) {
  return label.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase().trim().replace(/[^a-z0-9]+/g, "_").replace(/^_|_$/g, "");
}

export default function ProductOptionsAdmin({ productId, disabled = false }) {
  const [options, setOptions] = useState([]);
  const [form, setForm] = useState(emptyOption);
  const [items, setItems] = useState([{ ...emptyItem }]);
  const [customFields, setCustomFields] = useState([]);
  const [editingId, setEditingId] = useState(null);
  const [step, setStep] = useState(0);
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

  function reset() {
    setForm(emptyOption);
    setItems([{ ...emptyItem }]);
    setCustomFields([]);
    setEditingId(null);
    setStep(0);
    setError("");
  }

  function edit(option) {
    setEditingId(option.id);
    setForm({
      name: option.name,
      option_type: option.option_type,
      price: String(option.price),
      discount_type: option.discount_type || "",
      discount_value: option.discount_value == null ? "" : String(option.discount_value)
    });
    setItems((option.product_option_items || []).map(item => ({
      id: item.id, name: item.name, min_quantity: String(item.min_quantity), max_quantity: String(item.max_quantity)
    })).concat((option.product_option_items || []).length ? [] : [{ ...emptyItem }]));
    setCustomFields((option.customization_fields || []).map(field => ({
      label: field.label || "", type: field.type === "textarea" ? "textarea" : "text", required: !!field.required
    })));
    setStep(0);
    setError("");
  }

  function validateStep() {
    if (step === 0) {
      const price = Number(form.price);
      if (!form.name.trim() || form.name.trim().length < 2) return "Dê um nome para esta opção.";
      if (form.price === "" || !Number.isFinite(price) || price < 0) return "Informe um preço válido.";
    }
    if (step === 1 && form.option_type === "kit") {
      const cleanItems = items.filter(item => item.name.trim());
      if (!cleanItems.length) return "Adicione pelo menos uma peça ao kit.";
      if (cleanItems.some(item => !Number.isInteger(Number(item.min_quantity)) || !Number.isInteger(Number(item.max_quantity)) || Number(item.min_quantity) < 0 || Number(item.max_quantity) < Number(item.min_quantity))) {
        return "Confira as quantidades mínimas e máximas das peças.";
      }
    }
    if (step === 2) {
      const price = Number(form.price);
      const discount = form.discount_value === "" ? null : Number(form.discount_value);
      if (form.discount_type && (!Number.isFinite(discount) || discount < 0 || (form.discount_type === "percent" && discount > 100) || (form.discount_type === "amount" && discount > price))) {
        return "Confira o desconto. Ele não pode ser maior que o preço da opção.";
      }
      if (customFields.some(field => !field.label.trim())) return "Preencha o nome de cada campo de personalização ou remova o campo vazio.";
    }
    return "";
  }

  function nextStep() {
    const validation = validateStep();
    if (validation) { setError(validation); return; }
    setError("");
    setStep(current => Math.min(3, current + 1));
  }

  async function save() {
    const validation = validateStep();
    if (validation) { setError(validation); return; }
    const cleanItems = (form.option_type === "kit" ? items : []).filter(item => item.name.trim()).map((item, index) => ({
      name: item.name.trim(), min_quantity: Number(item.min_quantity), max_quantity: Number(item.max_quantity), sort_order: index
    }));
    const fields = customFields.filter(field => field.label.trim()).map(field => ({
      key: fieldKey(field.label), label: field.label.trim(), type: field.type, required: field.required
    }));
    if (fields.some(field => !field.key)) { setError("Use um nome válido para o campo de personalização."); return; }

    setBusy(true);
    setError("");
    try {
      const payload = {
        product_id: productId,
        name: form.name.trim(),
        option_type: form.option_type,
        price: Number(form.price),
        discount_type: form.discount_type || null,
        discount_value: form.discount_type ? Number(form.discount_value) : null,
        customization_fields: fields,
        active: true,
        sort_order: editingId ? (options.find(item => item.id === editingId)?.sort_order || 0) : options.length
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
      await loadOptions();
      reset();
    } catch (saveError) {
      setError("Não foi possível salvar: " + saveError.message);
    } finally {
      setBusy(false);
    }
  }

  async function remove(option) {
    if (!window.confirm('Remover a opção "' + option.name + '"?')) return;
    setBusy(true);
    setError("");
    const { error: deleteError } = await supabase.from("product_options").delete().eq("id", option.id);
    if (deleteError) setError("Não foi possível remover: " + deleteError.message);
    else {
      if (editingId === option.id) reset();
      await loadOptions();
    }
    setBusy(false);
  }

  const finalPrice = Math.max(0, Number(form.price || 0) - (
    form.discount_type === "percent" ? Number(form.price || 0) * Number(form.discount_value || 0) / 100 :
    form.discount_type === "amount" ? Number(form.discount_value || 0) : 0
  ));

  return (
    <section className="admin-product-options">
      <div className="admin-options-intro">
        <div>
          <span className="admin-options-eyebrow">VENDA DO SEU PRODUTO</span>
          <h3>Opções de compra e kits</h3>
          <p>Crie opções para o cliente escolher. A opção “Avulso (teste)” do Preview é provisória. Para editar o preço, cadastre uma opção “Avulso” aqui; ela substituirá automaticamente a opção provisória.</p>
        </div>
        <span className="admin-options-count">{options.length} {options.length === 1 ? "opção cadastrada" : "opções cadastradas"}</span>
      </div>

      {options.length > 0 && <div className="admin-options-list">
        {options.map(option => (
          <article className="admin-option-row" key={option.id}>
            <div>
              <strong>{option.name}</strong>
              <small>{option.option_type === "kit" ? "Kit" : "Peça avulsa"} · {formatCurrency(option.price)}{option.discount_type ? " · desconto aplicado" : ""} · {(option.product_option_items || []).length} peça(s)</small>
            </div>
            <div>
              <button type="button" className="button button-outline" onClick={() => edit(option)} disabled={busy || disabled}>Editar</button>
              <button type="button" className="admin-delete-button" onClick={() => remove(option)} disabled={busy || disabled} aria-label={"Remover " + option.name}><Trash2 size={15}/></button>
            </div>
          </article>
        ))}
      </div>}

      <div className="admin-option-wizard">
        <div className="admin-wizard-heading">
          <div>
            <span className="admin-options-eyebrow">{editingId ? "EDITANDO OPÇÃO" : "NOVA OPÇÃO"}</span>
            <h4>{editingId ? "Atualizar opção de compra" : "Vamos criar uma opção?"}</h4>
          </div>
          {editingId && <button type="button" className="admin-wizard-cancel" onClick={reset} disabled={busy}>Cancelar edição <X size={14}/></button>}
        </div>

        <ol className="admin-wizard-progress" aria-label="Etapas da configuração">
          {steps.map((label, index) => (
            <li key={label} className={index === step ? "current" : index < step ? "completed" : ""}>
              <span>{index < step ? <Check size={13}/> : index + 1}</span>
              <small>{label}</small>
            </li>
          ))}
        </ol>

        {step === 0 && <div className="admin-wizard-panel">
          <h5>O que o cliente vai poder comprar?</h5>
          <p>Escolha um nome fácil de entender e informe quanto essa opção custa.</p>
          <div className="admin-wizard-type-choices">
            <button type="button" className={form.option_type === "single" ? "selected" : ""} onClick={() => setForm(current => ({ ...current, option_type: "single" }))}>
              <strong>Peça avulsa</strong><span>Venda de uma peça individual.</span>
            </button>
            <button type="button" className={form.option_type === "kit" ? "selected" : ""} onClick={() => setForm(current => ({ ...current, option_type: "kit" }))}>
              <strong>Kit de peças</strong><span>Uma combinação com várias peças.</span>
            </button>
          </div>
          <div className="admin-wizard-fields">
            <label>Nome que aparecerá para o cliente<input required maxLength={100} value={form.name} onChange={event => setForm({ ...form, name: event.target.value })} placeholder={form.option_type === "kit" ? "Ex.: Kit com 4 peças" : "Ex.: Unidade"}/></label>
            <label>Preço desta opção (R$)<input type="number" min="0" step="0.01" required value={form.price} onChange={event => setForm({ ...form, price: event.target.value })} placeholder="Ex.: 50,00"/></label>
          </div>
          <div className="admin-wizard-tip"><strong>Preço de teste:</strong> para editar o valor de “Avulso (teste)” do Preview, cadastre uma opção avulsa com o preço desejado; ao existir uma opção avulsa salva, ela substitui a provisória. {form.option_type === "single" ? "Este é o preço por unidade. O total será calculado pela quantidade escolhida pelo cliente." : "Se o kit tiver uma única peça, o preço será multiplicado pela quantidade. Se tiver várias peças, o preço será do kit completo."}</div>
        </div>}

        {step === 1 && <div className="admin-wizard-panel">
          <h5>{form.option_type === "kit" ? "O que vem dentro do kit?" : "Esta opção não precisa de composição"}</h5>
          <p>{form.option_type === "kit" ? "Adicione as peças e indique a quantidade mínima e máxima. Para um kit fechado com 10 unidades, informe mínimo 10 e máximo 10: o seletor ficará travado nessa quantidade. Com uma única peça e quantidade variável, o preço será por unidade." : "Como você escolheu peça avulsa, pode seguir para a próxima etapa."}</p>
          {form.option_type === "kit" && <div className="admin-option-items">
            {items.map((item, index) => <div className="admin-option-item-card" key={index}>
              <label>Nome da peça<input value={item.name} onChange={event => setItems(current => current.map((value, i) => i === index ? { ...value, name: event.target.value } : value))} placeholder={"Ex.: Peça " + (index + 1)}/></label>
              <label>Mínimo<input aria-label={"Quantidade mínima da peça " + (index + 1)} type="number" min="0" value={item.min_quantity} onChange={event => setItems(current => current.map((value, i) => i === index ? { ...value, min_quantity: event.target.value } : value))}/></label>
              <label>Máximo<input aria-label={"Quantidade máxima da peça " + (index + 1)} type="number" min="0" value={item.max_quantity} onChange={event => setItems(current => current.map((value, i) => i === index ? { ...value, max_quantity: event.target.value } : value))}/></label>
              <button type="button" className="admin-delete-button" onClick={() => setItems(current => current.filter((_, i) => i !== index))} aria-label="Remover peça"><X size={14}/></button>
            </div>)}
            <button type="button" className="button button-outline admin-add-item" onClick={() => setItems(current => [...current, { ...emptyItem }])}><Plus size={15}/> Adicionar outra peça</button>
          </div>}
        </div>}

        {step === 2 && <div className="admin-wizard-panel">
          <h5>Quer oferecer algum benefício?</h5>
          <p>Desconto e personalização são opcionais. Se não precisar, é só continuar.</p>
          <div className="admin-wizard-fields">
            <label>Deseja dar desconto?
              <select value={form.discount_type} onChange={event => setForm({ ...form, discount_type: event.target.value, discount_value: event.target.value ? form.discount_value : "" })}>
                <option value="">Sem desconto</option><option value="percent">Porcentagem (%)</option><option value="amount">Valor em reais (R$)</option>
              </select>
            </label>
            {form.discount_type && <label>Valor do desconto<input type="number" min="0" step="0.01" value={form.discount_value} onChange={event => setForm({ ...form, discount_value: event.target.value })} placeholder={form.discount_type === "percent" ? "Ex.: 10" : "Ex.: 5,00"}/></label>}
          </div>
          {form.discount_type && <div className="admin-wizard-price-preview"><span>Preço com desconto</span><strong>{formatCurrency(finalPrice)}</strong></div>}
          <div className="admin-wizard-custom">
            <div><strong>Personalização</strong><small>O cliente poderá informar algum detalhe? Ex.: nome, frase ou observação.</small></div>
            {customFields.map((field, index) => <div className="admin-wizard-custom-row" key={index}>
              <label>O que o cliente deve informar?<input value={field.label} onChange={event => setCustomFields(current => current.map((item, i) => i === index ? { ...item, label: event.target.value } : item))} placeholder="Ex.: Nome para personalizar"/></label>
              <label>Formato<select value={field.type} onChange={event => setCustomFields(current => current.map((item, i) => i === index ? { ...item, type: event.target.value } : item))}><option value="text">Resposta curta</option><option value="textarea">Texto maior</option></select></label>
              <label className="admin-wizard-required"><input type="checkbox" checked={field.required} onChange={event => setCustomFields(current => current.map((item, i) => i === index ? { ...item, required: event.target.checked } : item))}/> Obrigatório</label>
              <button type="button" className="admin-delete-button" onClick={() => setCustomFields(current => current.filter((_, i) => i !== index))} aria-label="Remover personalização"><X size={14}/></button>
            </div>)}
            <button type="button" className="button button-outline admin-add-item" onClick={() => setCustomFields(current => [...current, { ...emptyField }])}><Plus size={15}/> Adicionar personalização</button>
          </div>
        </div>}

        {step === 3 && <div className="admin-wizard-panel">
          <h5>Confira sua opção antes de salvar</h5>
          <p>Está tudo certo? Você poderá editar esta opção depois.</p>
          <div className="admin-wizard-summary">
            <div><span>Nome</span><strong>{form.name || "—"}</strong></div>
            <div><span>Tipo</span><strong>{form.option_type === "kit" ? "Kit de peças" : "Peça avulsa"}</strong></div>
            <div><span>Preço</span><strong>{formatCurrency(Number(form.price || 0))}</strong></div>
            {form.discount_type && <div><span>Preço com desconto</span><strong>{formatCurrency(finalPrice)}</strong></div>}
            {form.option_type === "kit" && <div className="admin-wizard-summary-wide"><span>Composição</span><strong>{items.filter(item => item.name.trim()).map(item => item.name + " (" + item.min_quantity + "–" + item.max_quantity + ")").join(", ") || "Nenhuma peça adicionada"}</strong></div>}
            {customFields.length > 0 && <div className="admin-wizard-summary-wide"><span>Personalização</span><strong>{customFields.filter(field => field.label.trim()).map(field => field.label + (field.required ? " · obrigatório" : "")).join(", ")}</strong></div>}
          </div>
          <div className="admin-wizard-tip">Ao salvar, esta opção ficará disponível no cadastro do produto. Você ainda poderá adicionar outras opções, como Kit com 2 ou Kit completo.</div>
        </div>}

        {error && <p className="form-error" role="alert">{error}</p>}
        <div className="admin-wizard-actions">
          <button type="button" className="button button-outline" onClick={() => { setError(""); setStep(current => Math.max(0, current - 1)); }} disabled={step === 0 || busy}><ChevronLeft size={16}/> Voltar</button>
          {step < 3
            ? <button type="button" className="button button-dark" onClick={nextStep} disabled={busy || disabled}>Continuar <ChevronRight size={16}/></button>
            : <button type="button" className="button button-dark" onClick={save} disabled={busy || disabled}><Save size={15}/>{busy ? "Salvando..." : editingId ? "Salvar alterações" : "Salvar opção"}</button>}
        </div>
      </div>
    </section>
  );
}
