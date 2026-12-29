const number = (import.meta.env.VITE_WHATSAPP_NUMBER || '5513997092751').replace(/\D/g, '');

function buildProductDetails(product, customization = '', selection = null) {
  if (selection?.option) {
    const option = selection.option;
    const discount = Number(option.price || 0) - Number(selection.total || 0);
    return [
      `Produto: ${product.name}`,
      `Opção: ${option.name} (${option.option_type === 'kit' ? 'Kit' : 'Avulso'})`,
      `Preço base: ${Number(option.price).toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' })}`,
      discount > 0 ? `Desconto: ${discount.toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' })}` : null,
      `Total: ${Number(selection.total).toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' })}`,
      Object.entries(selection.items || {}).filter(([, quantity]) => Number(quantity) > 0).length
        ? 'Peças: ' + Object.entries(selection.items).filter(([, quantity]) => Number(quantity) > 0).map(([name, quantity]) => `${name}: ${quantity}`).join(', ')
        : null,
      Object.entries(selection.customization || {}).map(([key, value]) => `${key}: ${value}`).join('\n') || null,
      customization ? `Personalização adicional: ${customization}` : null,
      `Link: ${window.location.origin}/produto/${product.slug}`
    ].filter(Boolean);
  }
  const price = product.price_mode === 'quote' ? 'Preço sob consulta' : `Preço: ${Number(product.price).toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' })}`;
  return [
    `Produto: ${product.name}`,
    price,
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
