import jsPDF from 'jspdf';
import autoTable from 'jspdf-autotable';

/** One table in a report: a heading, its column titles and its rows. */
export interface ReportSection {
  heading: string;
  head: string[];
  body: (string | number)[][];
  /** Shown instead of an empty table. */
  emptyText?: string;
}

/** A headline figure, shown as a tile at the top of the first page. */
export interface ReportFigure {
  label: string;
  value: string;
}

export interface ReportDefinition {
  title: string;
  /** e.g. the period the figures cover. */
  subtitle?: string;
  /** Who made it and when, printed under the title. */
  preparedBy?: string;
  generatedAt?: Date;
  figures?: ReportFigure[];
  sections: ReportSection[];
}

const BRAND: [number, number, number] = [1, 118, 211];
const MUTED: [number, number, number] = [107, 114, 128];
const MARGIN = 40;

/**
 * A report as an A4 PDF: title, period and author, headline figures as tiles, then
 * one table per section, with page numbers on every page. Text-only (no images), so it stays
 * small enough to attach to an email.
 */
export function buildReportPdf(report: ReportDefinition): jsPDF {
  const doc = new jsPDF('p', 'pt', 'a4');
  const width = doc.internal.pageSize.getWidth();
  const generatedAt = report.generatedAt ?? new Date();

  doc.setFontSize(18);
  doc.setTextColor(...BRAND);
  doc.text(report.title, MARGIN, 48);

  doc.setFontSize(10);
  doc.setTextColor(...MUTED);
  const meta = [
    report.subtitle,
    `Generated ${generatedAt.toLocaleString('en-US', { dateStyle: 'medium', timeStyle: 'short' })}`
      + (report.preparedBy ? ` by ${report.preparedBy}` : ''),
  ].filter(Boolean) as string[];
  meta.forEach((line, i) => doc.text(line, MARGIN, 66 + i * 14));
  let y = 66 + meta.length * 14 + 10;

  const figures = report.figures ?? [];
  if (figures.length) {
    const perRow = 4;
    const gap = 8;
    const tileW = (width - MARGIN * 2 - gap * (perRow - 1)) / perRow;
    const tileH = 44;
    figures.forEach((f, i) => {
      const x = MARGIN + (i % perRow) * (tileW + gap);
      const top = y + Math.floor(i / perRow) * (tileH + gap);
      doc.setDrawColor(226, 232, 240);
      doc.setFillColor(248, 250, 252);
      doc.roundedRect(x, top, tileW, tileH, 4, 4, 'FD');
      doc.setFontSize(8);
      doc.setTextColor(...MUTED);
      doc.text(fit(doc, f.label, tileW - 16), x + 8, top + 15);
      doc.setFontSize(13);
      doc.setTextColor(17, 24, 39);
      doc.text(fit(doc, f.value, tileW - 16), x + 8, top + 34);
    });
    y += Math.ceil(figures.length / perRow) * (tileH + gap) + 8;
  }

  for (const section of report.sections) {
    if (y > doc.internal.pageSize.getHeight() - 100) { doc.addPage(); y = MARGIN + 8; }
    doc.setFontSize(12);
    doc.setTextColor(17, 24, 39);
    doc.text(section.heading, MARGIN, y + 12);
    y += 20;
    if (!section.body.length) {
      doc.setFontSize(9);
      doc.setTextColor(...MUTED);
      doc.text(section.emptyText ?? 'Nothing in this period.', MARGIN, y + 10);
      y += 28;
      continue;
    }
    autoTable(doc, {
      head: [section.head],
      body: section.body.map(r => r.map(c => String(c))),
      startY: y,
      margin: { left: MARGIN, right: MARGIN },
      theme: 'grid',
      styles: { fontSize: 8.5, cellPadding: 4 },
      headStyles: { fillColor: BRAND },
      alternateRowStyles: { fillColor: [245, 247, 249] },
    });
    y = (doc as any).lastAutoTable.finalY + 20;
  }

  const pages = doc.getNumberOfPages();
  for (let p = 1; p <= pages; p++) {
    doc.setPage(p);
    doc.setFontSize(8);
    doc.setTextColor(...MUTED);
    doc.text(`${report.title} · Page ${p} of ${pages}`, width / 2, doc.internal.pageSize.getHeight() - 20, { align: 'center' });
  }
  return doc;
}

/** A file name for the report: its title, the date, ".pdf". */
export function reportFileName(title: string, at = new Date()): string {
  const slug = title.trim().replace(/[^A-Za-z0-9]+/g, '-').replace(/^-|-$/g, '') || 'Report';
  return `${slug}-${at.toISOString().slice(0, 10)}.pdf`;
}

function fit(doc: jsPDF, text: string, maxWidth: number): string {
  if (doc.getTextWidth(text) <= maxWidth) { return text; }
  let cut = text;
  while (cut.length > 1 && doc.getTextWidth(cut + '…') > maxWidth) { cut = cut.slice(0, -1); }
  return cut + '…';
}

/**
 * Hands the report to the system share sheet as a PDF file, so it goes out as an email
 * attachment (Outlook, Mail, Teams) where the browser can share files. Elsewhere the PDF is
 * downloaded and the mail app opened with the subject filled in, for the file to be attached.
 */
export async function shareReportPdf(doc: jsPDF, fileName: string, title: string): Promise<'shared' | 'downloaded' | 'cancelled'> {
  const file = new File([doc.output('blob')], fileName, { type: 'application/pdf' });
  const nav = navigator as Navigator & { canShare?: (data: { files: File[] }) => boolean };
  if (nav.share && nav.canShare?.({ files: [file] })) {
    try {
      await nav.share({ files: [file], title, text: title });
      return 'shared';
    } catch (err: any) {
      if (err?.name === 'AbortError') { return 'cancelled'; }
    }
  }
  doc.save(fileName);
  window.location.href = `mailto:?subject=${encodeURIComponent(title)}`
    + `&body=${encodeURIComponent(`Please find the attached report: ${fileName}`)}`;
  return 'downloaded';
}
