import React from 'react';
import { Document, Page, View, Text, Image, StyleSheet } from '@react-pdf/renderer';

const COLORS = {
  green: '#233A22',
  dark: '#1F4938',
  muted: '#718071',
  gold: '#A58D62',
  line: '#E3E8E0',
  pale: '#F5F7F4',
  white: '#FFFFFF',
  text: '#304237'
};

const styles = StyleSheet.create({
  page: { paddingTop: 34, paddingHorizontal: 42, paddingBottom: 52, fontFamily: 'Helvetica', fontSize: 8, color: COLORS.text, backgroundColor: COLORS.white },
  topRule: { height: 7, backgroundColor: COLORS.dark, marginTop: -34, marginHorizontal: -42, marginBottom: 22 },
  brand: { flexDirection: 'row', alignItems: 'center', marginBottom: 25 },
  mark: { width: 39, height: 39, borderWidth: 1.5, borderColor: '#8FA080', borderRadius: 5, alignItems: 'center', justifyContent: 'center', marginRight: 12 },
  markText: { fontSize: 14, fontFamily: 'Helvetica-Bold', color: COLORS.green, letterSpacing: 1 },
  brandName: { fontSize: 12, fontFamily: 'Helvetica-Bold', letterSpacing: 2.1, color: COLORS.green },
  brandSub: { marginTop: 4, fontSize: 6, letterSpacing: 1.3, color: COLORS.muted },
  proposal: { marginLeft: 'auto', alignItems: 'flex-end' },
  proposalTitle: { fontSize: 7, fontFamily: 'Helvetica-Bold', letterSpacing: 1.3, color: COLORS.gold },
  proposalDate: { marginTop: 5, fontSize: 8, color: COLORS.muted },
  title: { fontSize: 23, fontFamily: 'Times-Bold', color: COLORS.green, marginBottom: 8 },
  titleAccent: { width: 42, height: 3, backgroundColor: '#B49B6B', marginBottom: 19 },
  customer: { flexDirection: 'row', backgroundColor: COLORS.pale, borderWidth: 1, borderColor: COLORS.line, borderRadius: 6, paddingVertical: 12, paddingHorizontal: 14, marginBottom: 22 },
  customerCol: { flex: 1 },
  customerColRight: { flex: 1, borderLeftWidth: 1, borderLeftColor: '#DCE3DA', paddingLeft: 15 },
  label: { fontSize: 6, letterSpacing: 1.3, fontFamily: 'Helvetica-Bold', color: COLORS.muted, marginBottom: 5 },
  customerValue: { fontSize: 12, fontFamily: 'Times-Bold', color: '#294537' },
  sectionTitle: { fontSize: 8, fontFamily: 'Helvetica-Bold', letterSpacing: 1.2, color: '#294537', marginBottom: 8 },
  tableHeader: { flexDirection: 'row', alignItems: 'center', backgroundColor: COLORS.pale, borderTopWidth: 1, borderBottomWidth: 1, borderColor: COLORS.line, paddingVertical: 7, paddingHorizontal: 5 },
  th: { fontSize: 6, fontFamily: 'Helvetica-Bold', color: COLORS.muted, letterSpacing: 0.45 },
  row: { flexDirection: 'row', alignItems: 'center', borderBottomWidth: 1, borderBottomColor: COLORS.line, paddingVertical: 8, paddingHorizontal: 5, minHeight: 57 },
  index: { width: '5%', color: COLORS.gold, fontFamily: 'Helvetica-Bold', fontSize: 8 },
  imageCell: { width: '13%', paddingRight: 7 },
  itemImage: { width: 43, height: 43, objectFit: 'contain', borderRadius: 4, borderWidth: 1, borderColor: COLORS.line, backgroundColor: '#F7F8F5' },
  noImage: { width: 43, height: 43, borderWidth: 1, borderColor: COLORS.line, alignItems: 'center', justifyContent: 'center', color: '#8A9685', fontSize: 7 },
  description: { width: '34%', paddingRight: 7 },
  itemName: { fontSize: 8, fontFamily: 'Helvetica-Bold', color: '#263D32', marginBottom: 4 },
  itemMeta: { fontSize: 6, color: COLORS.muted, lineHeight: 1.35 },
  tag: { fontSize: 5, color: COLORS.gold, letterSpacing: 0.6, marginBottom: 3 },
  measure: { width: '10%', textAlign: 'right', fontSize: 7 },
  quantity: { width: '7%', textAlign: 'right', fontSize: 7 },
  unit: { width: '14%', textAlign: 'right', fontSize: 7 },
  subtotal: { width: '17%', textAlign: 'right', fontSize: 7, fontFamily: 'Helvetica-Bold', color: '#244536' },
  summary: { flexDirection: 'row', marginTop: 21, gap: 18 },
  notes: { width: '53%', minHeight: 75, borderWidth: 1, borderStyle: 'dashed', borderColor: '#D8DED5', borderRadius: 6, padding: 11 },
  notesText: { fontSize: 7, lineHeight: 1.55, color: COLORS.muted },
  financials: { flex: 1 },
  financialRow: { flexDirection: 'row', justifyContent: 'space-between', paddingVertical: 5, fontSize: 7, color: '#687468' },
  financialValue: { fontFamily: 'Helvetica-Bold', color: COLORS.text },
  grandTotal: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', backgroundColor: COLORS.dark, borderRadius: 6, paddingVertical: 11, paddingHorizontal: 12, marginTop: 7 },
  totalLabel: { fontSize: 7, letterSpacing: 1, fontFamily: 'Helvetica-Bold', color: COLORS.white },
  totalHint: { fontSize: 6, marginTop: 3, color: '#D5DFD5' },
  totalValue: { fontSize: 17, fontFamily: 'Times-Bold', color: COLORS.white },
  footer: { position: 'absolute', left: 42, right: 42, bottom: 22, borderTopWidth: 1, borderTopColor: COLORS.line, paddingTop: 8, flexDirection: 'row', justifyContent: 'space-between', color: '#8A9488', fontSize: 6 },
  footerBrand: { fontFamily: 'Helvetica-Bold', color: '#294537', letterSpacing: 1.3 },
  pageNumber: { position: 'absolute', bottom: 22, right: 42, fontSize: 6, color: '#8A9488' }
});

function QuoteRow({ item, index, money }) {
  const image = item.image || item.productImage;
  const name = item.source === 'custom' ? (item.customName || 'Item personalizado') : (item.productName || 'Produto do catálogo');
  const quantity = Math.max(0, Number(item.quantity) || 0);
  const unitPrice = Number(item.unitPrice) || 0;
  return (
    <View style={styles.row} wrap={false}>
      <Text style={styles.index}>{String(index + 1).padStart(2, '0')}</Text>
      <View style={styles.imageCell}>
        {image ? <Image src={image} style={styles.itemImage} /> : <View style={styles.noImage}><Text>CAN</Text></View>}
      </View>
      <View style={styles.description}>
        <Text style={styles.itemName}>{name}</Text>
        <Text style={styles.tag}>{item.source === 'custom' ? 'PERSONALIZADO' : 'CATÁLOGO'}</Text>
        <Text style={styles.itemMeta}>{item.specification || (item.dimensionCm ? 'Produto sob medida' : '—')}</Text>
      </View>
      <Text style={styles.measure}>{item.dimensionCm ? item.dimensionCm + ' cm' : '—'}</Text>
      <Text style={styles.quantity}>{quantity}</Text>
      <Text style={styles.unit}>{money(unitPrice)}</Text>
      <Text style={styles.subtotal}>{money(unitPrice * quantity)}</Text>
    </View>
  );
}

export default function CustomerQuotePDF({ customer, validity, issueDate, items, notes, subtotal, discount, discountLabel, total, money }) {
  return (
    <Document title="Proposta comercial - CAN GROUP" author="CAN GROUP" subject="Orçamento de produtos personalizados">
      <Page size="A4" style={styles.page} wrap>
        <View style={styles.topRule} />
        <View style={styles.brand}>
          <View style={styles.mark}><Text style={styles.markText}>CAN</Text></View>
          <View>
            <Text style={styles.brandName}>CAN GROUP</Text>
            <Text style={styles.brandSub}>IMPRESSÃO 3D · PERSONALIZADOS</Text>
          </View>
          <View style={styles.proposal}>
            <Text style={styles.proposalTitle}>PROPOSTA COMERCIAL</Text>
            <Text style={styles.proposalDate}>Emitida em {issueDate}</Text>
          </View>
        </View>
        <Text style={styles.title}>Orçamento de produtos</Text>
        <View style={styles.titleAccent} />
        <View style={styles.customer}>
          <View style={styles.customerCol}>
            <Text style={styles.label}>CLIENTE</Text>
            <Text style={styles.customerValue}>{customer || 'Cliente não informado'}</Text>
          </View>
          <View style={styles.customerColRight}>
            <Text style={styles.label}>VALIDADE DA PROPOSTA</Text>
            <Text style={styles.customerValue}>{validity}</Text>
          </View>
        </View>
        <Text style={styles.sectionTitle}>PRODUTOS E VALORES</Text>
        <View style={styles.tableHeader} fixed>
          <Text style={[styles.th, { width: '5%' }]}>Nº</Text>
          <Text style={[styles.th, { width: '13%' }]}>IMAGEM</Text>
          <Text style={[styles.th, { width: '34%' }]}>DESCRIÇÃO</Text>
          <Text style={[styles.th, { width: '10%', textAlign: 'right' }]}>MEDIDA</Text>
          <Text style={[styles.th, { width: '7%', textAlign: 'right' }]}>QTD.</Text>
          <Text style={[styles.th, { width: '14%', textAlign: 'right' }]}>UNITÁRIO</Text>
          <Text style={[styles.th, { width: '17%', textAlign: 'right' }]}>TOTAL</Text>
        </View>
        {items.map((item, index) => <QuoteRow key={item.id || index} item={item} index={index} money={money} />)}
        <View style={styles.summary} wrap={false}>
          <View style={styles.notes}>
            <Text style={styles.label}>OBSERVAÇÕES</Text>
            <Text style={styles.notesText}>{notes || 'Prazo de produção, entrega e demais condições a combinar.'}</Text>
          </View>
          <View style={styles.financials}>
            <View style={styles.financialRow}><Text>Subtotal</Text><Text style={styles.financialValue}>{money(subtotal)}</Text></View>
            {discount > 0 ? <View style={styles.financialRow}><Text>{discountLabel}</Text><Text style={styles.financialValue}>− {money(discount)}</Text></View> : null}
            <View style={styles.grandTotal}>
              <View><Text style={styles.totalLabel}>TOTAL À VISTA</Text><Text style={styles.totalHint}>Pagamento com desconto aplicado</Text></View>
              <Text style={styles.totalValue}>{money(total)}</Text>
            </View>
          </View>
        </View>
        <View style={styles.footer} fixed>
          <Text style={styles.footerBrand}>CAN GROUP</Text>
          <Text>Produtos personalizados · Orçamento sujeito à validade informada.</Text>
        </View>
        <Text style={styles.pageNumber} render={({ pageNumber, totalPages }) => `${pageNumber} / ${totalPages}`} fixed />
      </Page>
    </Document>
  );
}
