import { buildReportPdf, reportFileName } from './report-pdf';

describe('report PDF', () => {
  const report = {
    title: 'CRM Sales Analytics',
    subtitle: 'Period: This Year',
    preparedBy: 'Salma',
    generatedAt: new Date(2030, 0, 2, 9, 30),
    figures: [{ label: 'Win Rate', value: '42%' }],
    sections: [
      { heading: 'Top Accounts', head: ['Account', 'Won revenue'], body: [['ACME', '$1,000']] },
      { heading: 'Lead Sources', head: ['Source'], body: [] },
    ],
  };

  it('carries the title, period, figures, tables and an empty-section note', () => {
    const text = buildReportPdf(report).output();
    for (const expected of ['CRM Sales Analytics', 'Period: This Year', 'by Salma', 'Win Rate', '42%', 'Top Accounts', 'ACME',
      'Nothing in this period.', 'Page 1 of 1']) {
      expect(text).toContain(expected);
    }
  });

  it('runs onto more pages for long tables and numbers them all', () => {
    const rows = Array.from({ length: 120 }, (_, i) => [`Account ${i}`, String(i)]);
    const doc = buildReportPdf({ ...report, sections: [{ heading: 'Top Accounts', head: ['Account', 'Won'], body: rows }] });
    expect(doc.getNumberOfPages()).toBeGreaterThan(1);
    expect(doc.output()).toContain(`Page ${doc.getNumberOfPages()} of ${doc.getNumberOfPages()}`);
  });

  it('names the file after the title and the date', () => {
    expect(reportFileName('CRM Sales Analytics', new Date('2030-01-02T10:00:00Z'))).toBe('CRM-Sales-Analytics-2030-01-02.pdf');
  });
});
