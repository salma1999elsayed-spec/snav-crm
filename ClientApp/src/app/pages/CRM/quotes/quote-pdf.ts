import jsPDF from 'jspdf';
import autoTable from 'jspdf-autotable';
import { Quote } from './quote.models';
import { formatQuoteMoney } from './quote-ui';

const ACCENT: [number, number, number] = [1, 118, 211];
const MUTED: [number, number, number] = [112, 110, 107];

function formatDate(value: string | null): string {
  if (!value) { return 'No expiry'; }
  // yyyy-mm-dd is a calendar date; parsing it with `new Date()` would read it as UTC midnight
  // and show the previous day anywhere west of Greenwich.
  const [y, m, d] = value.slice(0, 10).split('-').map(Number);
  return new Date(y, m - 1, d).toLocaleDateString('en-US', { year: 'numeric', month: 'short', day: 'numeric' });
}

function endOfLastTable(doc: jsPDF, fallback: number): number {
  return (doc as any).lastAutoTable?.finalY ?? fallback;
}

/**
 * Builds the customer-facing quote document. The same jsPDF instance backs both
 * "Generate PDF" (saved) and "Print View" (opened in the browser's PDF viewer), so what is
 * printed is exactly what is sent.
 */
export function buildQuotePdf(quote: Quote): jsPDF {
  const doc = new jsPDF('p', 'pt', 'a4');
  const pageWidth = doc.internal.pageSize.getWidth();
  const right = pageWidth - 40;
  const money = (v: number) => formatQuoteMoney(v, quote.currency);
  const net = quote.grandTotal;

  doc.setFontSize(22);
  doc.setTextColor(...ACCENT);
  doc.text('QUOTE', 40, 52);

  doc.setFontSize(12);
  doc.setTextColor(40, 40, 40);
  doc.text(doc.splitTextToSize(quote.name, pageWidth / 2), 40, 72);

  doc.setFontSize(9);
  doc.setTextColor(...MUTED);
  doc.text(`Quote Number: ${quote.quoteNumber}`, right, 44, { align: 'right' });
  doc.text(`Date: ${quote.createdDate ? formatDate(quote.createdDate) : '—'}`, right, 58, { align: 'right' });
  doc.text(`Valid Until: ${formatDate(quote.expirationDate)}`, right, 72, { align: 'right' });
  doc.text(`Status: ${quote.status}`, right, 86, { align: 'right' });

  autoTable(doc, {
    startY: 104,
    theme: 'plain',
    styles: { fontSize: 9, cellPadding: 3, textColor: [40, 40, 40] },
    headStyles: { textColor: MUTED, fontStyle: 'bold' },
    head: [['Prepared For']],
    body: [[
      `${quote.accountName || '—'}\nOpportunity: ${quote.opportunityName || '—'}`,
    ]],
  });

  autoTable(doc, {
    startY: endOfLastTable(doc, 104) + 16,
    theme: 'grid',
    styles: { fontSize: 9 },
    headStyles: { fillColor: ACCENT },
    footStyles: { fillColor: [243, 243, 243], textColor: [40, 40, 40] },
    columnStyles: {
      2: { halign: 'right' }, 3: { halign: 'right' }, 4: { halign: 'right' },
      5: { halign: 'right' }, 6: { halign: 'right' },
    },
    head: [['Product', 'Code', 'Qty', 'List Price', 'Sales Price', 'Disc. %', 'Line Total']],
    body: quote.lineItems.length
      ? quote.lineItems.map(l => [
        l.productName, l.productCode || '', String(l.quantity), money(l.listPrice),
        money(l.unitPrice), `${l.discount}%`, money(l.totalPrice),
      ])
      : [['No products on this quote.', '', '', '', '', '', '']],
    foot: [
      ['', '', '', '', 'Subtotal', '', money(quote.subtotal)],
      ['', '', '', '', 'Discount', `${quote.discount}%`, money(quote.subtotal - net)],
      ['', '', '', '', 'Grand Total', '', money(quote.grandTotal)],
    ],
  });

  // Tables paginate on their own; plain doc.text does not, so long free text goes in one too.
  const notes: string[][] = [];
  if (quote.description) { notes.push(['Notes'], [quote.description]); }
  if (notes.length) {
    autoTable(doc, {
      startY: endOfLastTable(doc, 104) + 20,
      theme: 'plain',
      styles: { fontSize: 9, cellPadding: 3, textColor: [40, 40, 40] },
      body: notes,
      didParseCell: data => {
        if (data.row.index % 2 === 0) {
          data.cell.styles.fontStyle = 'bold';
          data.cell.styles.textColor = MUTED;
        }
      },
    });
  }

  return doc;
}
