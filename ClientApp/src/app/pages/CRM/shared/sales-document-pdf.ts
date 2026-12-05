import jsPDF from 'jspdf';
import autoTable from 'jspdf-autotable';

import { formatQuoteMoney } from '../quotes/quote-ui';
import { formatCrmDate } from './crm-date.pipe';

/** One product line of an order or an invoice. */
export interface SalesDocumentLine {
  productName: string;
  productCode: string;
  quantity: number;
  unitPrice: number;
  /** Percentage, 0–100. */
  discount: number;
  totalPrice: number;
}

/** A table printed after the products, e.g. an invoice's payments. */
export interface SalesDocumentTable {
  heading: string;
  head: string[];
  body: string[][];
  /** Column indexes aligned right (amounts). */
  rightAligned?: number[];
  emptyText: string;
}

export interface SalesDocument {
  /** Printed large at the top right, e.g. "SALES ORDER". */
  title: string;
  /** Under the logo, e.g. the opportunity's name. */
  heading: string;
  /** Label and value pairs under the title: number, dates, status. */
  meta: [string, string][];
  /** Who the document is for: the account's name first. */
  customer: string[];
  /** What it comes from: opportunity, quote, order, contract. */
  references: [string, string][];
  currency: string;
  lines: SalesDocumentLine[];
  /** Rows under the products; the last one is printed bold. */
  totals: [string, number][];
  tables?: SalesDocumentTable[];
  /** Heading and text pairs printed last. */
  notes?: [string, string][];
}

/** The company logo, already drawn to a PNG, with its size on the page in points. */
export interface PdfLogo {
  dataUrl: string;
  width: number;
  height: number;
}

const ACCENT: [number, number, number] = [1, 118, 211];
const MUTED: [number, number, number] = [112, 110, 107];
const TEXT: [number, number, number] = [40, 40, 40];
const MARGIN = 40;
const LOGO_URL = 'assets/images/logo/full-logo.svg';
const LOGO_WIDTH = 120;

/**
 * A date on a document. A yyyy-mm-dd value is a calendar date and is shown as that day; parsed as
 * a timestamp it would be UTC midnight and show the previous day west of Greenwich.
 */
export function documentDate(value: string | null | undefined): string {
  if (!value) { return '—'; }
  const day = /^(\d{4})-(\d{2})-(\d{2})$/.exec(value);
  if (day) {
    return new Date(+day[1], +day[2] - 1, +day[3]).toLocaleDateString('en-US', { year: 'numeric', month: 'short', day: 'numeric' });
  }
  return formatCrmDate(value, 'mediumDate');
}

/** Products at their unit prices, before line discounts, to the cent. */
export function grossOf(lines: { quantity: number; unitPrice: number }[]): number {
  return Math.round(lines.reduce((sum, l) => sum + (l.quantity || 0) * (l.unitPrice || 0), 0) * 100) / 100;
}

let logoLoad: Promise<PdfLogo | null> | null = null;

/**
 * The company logo for documents. jsPDF cannot draw SVG, so the logo is drawn to a canvas once
 * and kept as a PNG. Null when it cannot be read; documents are then made without it.
 */
export function loadPdfLogo(url = LOGO_URL): Promise<PdfLogo | null> {
  if (!logoLoad) {
    logoLoad = rasterize(url).then(logo => {
      if (!logo) { logoLoad = null; }
      return logo;
    });
  }
  return logoLoad;
}

function rasterize(url: string): Promise<PdfLogo | null> {
  return new Promise(resolve => {
    if (typeof Image === 'undefined' || typeof document === 'undefined') { resolve(null); return; }
    const img = new Image();
    const timer = setTimeout(() => resolve(null), 3000);
    img.onload = () => {
      clearTimeout(timer);
      try {
        const ratio = img.naturalHeight && img.naturalWidth ? img.naturalHeight / img.naturalWidth : 97 / 300;
        // Three pixels a point, so the logo stays sharp when printed.
        const canvas = document.createElement('canvas');
        canvas.width = LOGO_WIDTH * 3;
        canvas.height = Math.round(LOGO_WIDTH * ratio * 3);
        const ctx = canvas.getContext('2d');
        if (!ctx) { resolve(null); return; }
        ctx.drawImage(img, 0, 0, canvas.width, canvas.height);
        resolve({ dataUrl: canvas.toDataURL('image/png'), width: LOGO_WIDTH, height: LOGO_WIDTH * ratio });
      } catch {
        resolve(null);
      }
    };
    img.onerror = () => { clearTimeout(timer); resolve(null); };
    img.src = url;
  });
}

function endOfLastTable(doc: jsPDF, fallback: number): number {
  return (doc as any).lastAutoTable?.finalY ?? fallback;
}

/**
 * A customer-facing order or invoice as an A4 PDF: logo, title and numbers, customer and
 * references, the products with their totals, any further tables and notes, and page numbers on
 * every page. The same document backs "Generate PDF" and "Print View", so what is printed is
 * what is sent.
 */
export function buildSalesDocumentPdf(source: SalesDocument, logo: PdfLogo | null = null, generatedAt = new Date()): jsPDF {
  const doc = new jsPDF('p', 'pt', 'a4');
  const pageWidth = doc.internal.pageSize.getWidth();
  const pageHeight = doc.internal.pageSize.getHeight();
  const right = pageWidth - MARGIN;
  const money = (v: number) => formatQuoteMoney(v, source.currency);

  let left = 52;
  if (logo) {
    doc.addImage(logo.dataUrl, 'PNG', MARGIN, 30, logo.width, logo.height);
    left = 30 + logo.height + 20;
  }
  doc.setFontSize(12);
  doc.setTextColor(...TEXT);
  const heading = doc.splitTextToSize(source.heading || '', pageWidth / 2 - MARGIN) as string[];
  doc.text(heading, MARGIN, left);
  left += heading.length * 14;

  doc.setFontSize(20);
  doc.setTextColor(...ACCENT);
  doc.text(source.title, right, 48, { align: 'right' });
  doc.setFontSize(9);
  doc.setTextColor(...MUTED);
  source.meta.forEach(([label, value], i) => doc.text(`${label}: ${value}`, right, 66 + i * 14, { align: 'right' }));
  const top = Math.max(left, 66 + source.meta.length * 14) + 8;

  autoTable(doc, {
    startY: top,
    theme: 'plain',
    margin: { left: MARGIN, right: MARGIN },
    styles: { fontSize: 9, cellPadding: 3, textColor: TEXT },
    headStyles: { textColor: MUTED, fontStyle: 'bold' },
    head: [['Bill To', 'Reference']],
    body: [[
      source.customer.filter(Boolean).join('\n') || '—',
      source.references.filter(([, v]) => !!v).map(([l, v]) => `${l}: ${v}`).join('\n') || '—',
    ]],
  });

  const lastTotal = source.totals.length - 1;
  autoTable(doc, {
    startY: endOfLastTable(doc, top) + 16,
    theme: 'grid',
    margin: { left: MARGIN, right: MARGIN, bottom: 50 },
    styles: { fontSize: 9 },
    headStyles: { fillColor: ACCENT },
    footStyles: { fillColor: [243, 243, 243], textColor: TEXT, fontStyle: 'normal' },
    columnStyles: { 2: { halign: 'right' }, 3: { halign: 'right' }, 4: { halign: 'right' }, 5: { halign: 'right' } },
    head: [['Product', 'Code', 'Qty', 'Unit Price', 'Disc. %', 'Line Total']],
    body: source.lines.length
      ? source.lines.map(l => [
        l.productName, l.productCode || '', String(l.quantity), money(l.unitPrice), `${l.discount || 0}%`, money(l.totalPrice),
      ])
      : [['No products.', '', '', '', '', '']],
    foot: source.totals.map(([label, value]) => ['', '', '', '', label, money(value)]),
    didParseCell: data => {
      if (data.section === 'foot' && data.row.index === lastTotal) { data.cell.styles.fontStyle = 'bold'; }
    },
  });

  for (const table of source.tables ?? []) {
    const columns: Record<number, { halign: 'right' }> = {};
    (table.rightAligned ?? []).forEach(i => columns[i] = { halign: 'right' });
    doc.setFontSize(11);
    doc.setTextColor(...TEXT);
    let y = endOfLastTable(doc, top) + 24;
    if (y > pageHeight - 90) { doc.addPage(); y = 50; }
    doc.text(table.heading, MARGIN, y);
    autoTable(doc, {
      startY: y + 8,
      theme: 'striped',
      margin: { left: MARGIN, right: MARGIN, bottom: 50 },
      styles: { fontSize: 9 },
      headStyles: { fillColor: [243, 243, 243], textColor: TEXT },
      columnStyles: columns,
      head: [table.head],
      body: table.body.length ? table.body : [[table.emptyText, ...table.head.slice(1).map(() => '')]],
    });
  }

  // Tables paginate on their own; plain doc.text does not, so long free text goes in one too.
  const notes = (source.notes ?? []).filter(([, text]) => !!text?.trim());
  if (notes.length) {
    autoTable(doc, {
      startY: endOfLastTable(doc, top) + 20,
      theme: 'plain',
      margin: { left: MARGIN, right: MARGIN, bottom: 50 },
      styles: { fontSize: 9, cellPadding: 3, textColor: TEXT },
      body: notes.flatMap(([title, text]) => [[title], [text]]),
      didParseCell: data => {
        if (data.row.index % 2 === 0) {
          data.cell.styles.fontStyle = 'bold';
          data.cell.styles.textColor = MUTED;
        }
      },
    });
  }

  const pages = doc.getNumberOfPages();
  const stamp = `Generated ${generatedAt.toLocaleString('en-US', { dateStyle: 'medium', timeStyle: 'short' })}`;
  for (let page = 1; page <= pages; page++) {
    doc.setPage(page);
    doc.setDrawColor(221, 219, 218);
    doc.line(MARGIN, pageHeight - 36, right, pageHeight - 36);
    doc.setFontSize(8);
    doc.setTextColor(...MUTED);
    doc.text(stamp, MARGIN, pageHeight - 24);
    doc.text(`Page ${page} of ${pages}`, right, pageHeight - 24, { align: 'right' });
  }

  return doc;
}

/** Saves the document, or opens it in the browser's PDF viewer to print. */
export type SalesDocumentOutcome = 'done' | 'failed' | 'blocked';

export async function saveSalesDocument(source: SalesDocument, fileName: string): Promise<SalesDocumentOutcome> {
  try {
    buildSalesDocumentPdf(source, await loadPdfLogo()).save(fileName);
    return 'done';
  } catch {
    return 'failed';
  }
}

/**
 * The window is opened before the logo is awaited: a pop-up opened after an await is no longer
 * the click's, and browsers block it.
 */
export async function printSalesDocument(source: SalesDocument): Promise<SalesDocumentOutcome> {
  const win = window.open('', '_blank');
  if (!win) { return 'blocked'; }
  try {
    win.location.href = String(buildSalesDocumentPdf(source, await loadPdfLogo()).output('bloburl'));
    return 'done';
  } catch {
    win.close();
    return 'failed';
  }
}
