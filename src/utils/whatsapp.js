const number = (import.meta.env.VITE_WHATSAPP_NUMBER || '5513997092751').replace(/\D/g, '');

function money(value) {
  return Number(value || 0).toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' });
}

function buildProductDetails(product, customization = '', selection = null) {
  const selectedCustomization = selection?.customization || {};
  if (selection?.option) {
    const option = selection.option;
    const base = Number(selection.baseTotal ?? option.price ?? 0);
    const total = Number(selection.total ?? option.price ?? 0);
    const discount = Number(selection.discountTotal ?? Math.max(0, base - total));
    return [
      `Produto: ${product.name}`,
      `Opção: ${option.name} (${option.option_type === 'kit' ? 'Kit' : 'Avulso'})`,
      (option.option_type === 'single' || (option.option_type === 'kit' && (option.product_option_items || []).length === 1)) ? `Quantidade: ${Number(selection.quantity || 1)}` : null,
      `Preço base: ${money(base)}`,
      discount > 0 ? `Desconto: ${money(discount)}` : 'Desconto: R$ 0,00',
      `Total: ${money(total)}`,
      Object.entries(selection.items || {}).filter(([, quantity]) => Number(quantity) > 0).length
        ? 'Peças: ' + Object.entries(selection.items).filter(([, quantity]) => Number(quantity) > 0).map(([name, quantity]) => `${name}: ${quantity}`).join(', ')
        : null,
      selectedCustomization.nome ? `Nome para personalizar: ${selectedCustomization.nome}` : null,
      selectedCustomization.cor ? `Cor escolhida: ${selectedCustomization.cor}` : null,
      Object.entries(selectedCustomization).filter(([key, value]) => !['nome', 'cor'].includes(key) && String(value).trim()).map(([key, value]) => `${key}: ${value}`).join('\n') || null,
      customization ? `Personalização adicional: ${customization}` : null,
      `Link: ${window.location.origin}/produto/${product.slug}`
    ].filter(Boolean);
  }
  const price = product.price_mode === 'quote' ? 'Preço sob consulta' : `Preço: ${money(product.price)}`;
  return [
    `Produto: ${product.name}`,
    price,
    selection?.quantity ? `Quantidade: ${selection.quantity}` : null,
    selectedCustomization.nome ? `Nome para personalizar: ${selectedCustomization.nome}` : null,
    selectedCustomization.cor ? `Cor escolhida: ${selectedCustomization.cor}` : null,
    Object.entries(selectedCustomization).filter(([key, value]) => !['nome', 'cor'].includes(key) && String(value).trim()).map(([key, value]) => `${key}: ${value}`).join('\n') || null,
    customization ? `Personalização: ${customization}` : null,
    `Link: ${window.location.origin}/produto/${product.slug}`
  ].filter(Boolean);
}

export function productWhatsAppUrl(product, customization = '', selection = null) {
  const message = ['Olá, CAN Group! Tenho interesse neste produto:', ...buildProductDetails(product, customization, selection)].join('\n');
  return `https://wa.me/${number}?text=${encodeURIComponent(message)}`;
}

export function paymentWhatsAppUrl(product, customization = '', selection = null) {
  const message = [
    'Olá, CAN Group! Já realizei o pagamento pela InfinitePay e quero enviar os dados para meu pedido.',
    ...buildProductDetails(product, customization, selection),
    '',
    'Quantidade:',
    'Nome completo:',
    'CEP:',
    'Endereço e número:',
    'Bairro:',
    'Cidade/Estado:',
    'Complemento:',
    '',
    'Vou encaminhar o comprovante para conferência.'
  ].join('\n');
  return `https://wa.me/${number}?text=${encodeURIComponent(message)}`;
}
