import { CommonModule } from '@angular/common';
import { Component, OnDestroy, OnInit } from '@angular/core';
import { PRODUCTS_URL, productLink } from '../products/products-url';
import { FormsModule } from '@angular/forms';
import { Router, RouterModule } from '@angular/router';
import { ButtonModule } from 'primeng/button';
import { ToastModule } from 'primeng/toast';
import { TooltipModule } from 'primeng/tooltip';
import { MessageService } from 'primeng/api';
import { BehaviorSubject, Subscription } from 'rxjs';
import {
  AnalyticsSnapshot, FamilyRevenueSlice, FunnelStage, PriceBookPerformanceRow,
  RangeKey, TopAccountRow, TopProductRow,
} from './analytics.models';
import { AnalyticsService } from './analytics.service';
import { ReportDefinition, buildReportPdf, reportFileName, shareReportPdf } from '../shared/report-pdf';
import { currentUserName } from '../shared/user-display.util';
import { brandColor } from '../shared/brand-colors';
import { CrmDatePipe } from '../shared/crm-date.pipe';

/** One arc of the doughnut, pre-computed so the template stays declarative. */
interface DonutArc extends FamilyRevenueSlice {
  d: string;
}

@Component({
  selector: 'app-analytics',
  standalone: true,
  imports: [CrmDatePipe, CommonModule, FormsModule, RouterModule, ButtonModule, ToastModule, TooltipModule],
  providers: [MessageService],
  templateUrl: './analytics.component.html',
  styleUrls: ['./analytics.component.scss'],
})
export class AnalyticsComponent implements OnInit, OnDestroy {

  rangeOptions: { label: string; value: RangeKey }[] = [
    { label: 'This Quarter', value: 'this_quarter' },
    { label: 'This Year', value: 'this_year' },
    { label: 'All Time', value: 'all_time' },
  ];
  rangeKey: RangeKey = 'all_time';

  /** For the template's bar widths. */
  readonly Math = Math;

  snapshot: AnalyticsSnapshot | null = null;
  donutArcs: DonutArc[] = [];
  /** When the figures on screen were computed, shown as an "As of" line. */
  asOf = new Date();

  /** the standard forecast category colours, least to most certain, then the lost one. */
  private readonly forecastColors: Record<string, string> = {
    'Pipeline': brandColor('chart-2'), 'Best Case': brandColor('chart-3'), 'Commit': brandColor('chart-4'), 'Closed': brandColor('chart-1'), 'Omitted': brandColor('border'),
  };

  private range$ = new BehaviorSubject<RangeKey>(this.rangeKey);
  private sub?: Subscription;

  constructor(
    private analytics: AnalyticsService,
    private messageService: MessageService,
    private router: Router,
  ) { }

  ngOnInit(): void {
    this.sub = this.analytics.snapshot(this.range$).subscribe(snap => {
      this.snapshot = snap;
      this.donutArcs = this.buildDonut(snap.familyRevenue);
      this.asOf = new Date();
    });
  }

  /** The period picker is a button group, so a click sets the range directly. */
  setRange(key: RangeKey): void {
    if (key === this.rangeKey) { return; }
    this.rangeKey = key;
    this.range$.next(key);
  }

  forecastColor(category: string): string {
    return this.forecastColors[category] || brandColor('text-muted');
  }

  /** Each forecast category's share of the total amount, for the stacked bar. */
  forecastShare(amount: number): number {
    const total = (this.snapshot?.forecastCategories || []).reduce((s, f) => s + f.amount, 0);
    return total ? (amount / total) * 100 : 0;
  }

  get forecastTotal(): number {
    return (this.snapshot?.forecastCategories || []).reduce((s, f) => s + f.amount, 0);
  }

  ngOnDestroy(): void {
    this.sub?.unsubscribe();
    this.range$.complete();
  }

  // ── toolbar ────────────────────────────────────────────────────────────────

  refresh(): void {
    // The streams are live, so this re-emits rather than re-fetches; it exists so a
    // user who wants to be certain can force the recompute.
    this.range$.next(this.rangeKey);
    this.messageService.add({
      severity: 'success', summary: 'Refreshed',
      detail: 'Metrics recalculated from the latest data.', life: 2500,
    });
  }

  /** The figures on screen as a standard report, the same numbers the CSV carries. */
  reportDefinition(s: AnalyticsSnapshot): ReportDefinition {
    const money = (n: number | null | undefined) => n == null ? '—' : '$' + Math.round(n).toLocaleString('en-US');
    const pct = (n: number | null | undefined) => n == null ? '—' : `${n.toFixed(1)}%`;
    return {
      title: 'CRM Sales Analytics',
      subtitle: `Period: ${s.range.label}`,
      preparedBy: currentUserName() || undefined,
      generatedAt: this.asOf,
      figures: s.kpis.map(k => ({ label: k.label, value: k.display })),
      sections: [
        { heading: 'Pipeline by Stage', head: ['Stage', 'Opportunities', 'Value'],
          body: s.funnel.map(f => [f.stage, f.count, money(f.value)]) },
        { heading: 'Forecast Categories', head: ['Category', 'Opportunities', 'Amount'],
          body: s.forecastCategories.map(fc => [fc.category, fc.count, money(fc.amount)]) },
        { heading: 'Pipeline Velocity', head: ['Measure', 'Value'], body: [
          ['Velocity ($/day)', money(s.velocity.velocity)],
          ['Total active amount', money(s.velocity.totalActiveAmount)],
          ['Overall win rate', s.velocity.winRate == null ? '—' : pct(s.velocity.winRate * 100)],
          ['Average sales cycle (days)', s.velocity.averageSalesCycleDays == null ? '—' : String(Math.round(s.velocity.averageSalesCycleDays))],
        ] },
        { heading: 'Lead Sources', head: ['Source', 'Leads', 'Converted', 'Conversion', 'Pipeline'],
          body: s.leadSources.map(l => [l.source, l.leadCount, l.convertedCount, pct(l.conversionRate), money(l.pipelineValue)]) },
        { heading: 'Top Accounts', head: ['Account', 'Won deals', 'Won revenue'],
          body: s.topAccounts.map(a => [a.accountName, a.dealCount, money(a.wonRevenue)]) },
        { heading: 'Revenue by Product Family', head: ['Family', 'Revenue', 'Share'],
          body: s.familyRevenue.map(f => [f.family, money(f.revenue), pct(f.share * 100)]) },
        { heading: 'Top Products', head: ['Product', 'Family', 'Quantity', 'Revenue'],
          body: s.topProducts.map(p => [p.productName, p.family, p.quantitySold, money(p.revenue)]) },
        { heading: 'Price Books', head: ['Price book', 'Opportunities', 'Revenue'],
          body: s.priceBookPerformance.map(b => [b.priceBookName + (b.isStandard ? ' (Standard)' : ''), b.opportunityCount, money(b.revenue)]) },
      ],
    };
  }

  exportPdf(): void {
    const s = this.snapshot;
    if (!s) { return; }
    const report = this.reportDefinition(s);
    buildReportPdf(report).save(reportFileName(report.title, this.asOf));
    this.messageService.add({ severity: 'success', summary: 'Report exported', detail: 'Saved as PDF.', life: 3000 });
  }

  /** Sends the PDF on as an attachment (share sheet), or downloads it and opens the mail app. */
  async emailPdf(): Promise<void> {
    const s = this.snapshot;
    if (!s) { return; }
    const report = this.reportDefinition(s);
    const outcome = await shareReportPdf(buildReportPdf(report), reportFileName(report.title, this.asOf), `${report.title} — ${s.range.label}`);
    if (outcome === 'downloaded') {
      this.messageService.add({ severity: 'info', summary: 'PDF downloaded', detail: 'Attach it to the email that opened.', life: 5000 });
    }
  }

  /**
   * Exports what is on screen as CSV. Built from the snapshot rather than scraped from
   * the DOM, so the file matches the numbers exactly.
   */
  exportReport(): void {
    const s = this.snapshot;
    if (!s) { return; }

    const rows: string[][] = [['Section', 'Item', 'Metric', 'Value']];
    s.kpis.forEach(k => rows.push(['KPI', k.label, 'Value', k.display]));
    s.familyRevenue.forEach(f => rows.push(['Revenue by Family', f.family, 'Revenue', String(f.revenue)]));
    s.topProducts.forEach(p => {
      rows.push(['Top Products', p.productName, 'Quantity', String(p.quantitySold)]);
      rows.push(['Top Products', p.productName, 'Revenue', String(p.revenue)]);
    });
    s.priceBookPerformance.forEach(b =>
      rows.push(['Price Books', b.priceBookName, 'Revenue', String(b.revenue)]));
    s.funnel.forEach(f => {
      rows.push(['Pipeline', f.stage, 'Count', String(f.count)]);
      rows.push(['Pipeline', f.stage, 'Value', String(f.value)]);
    });
    s.leadSources.forEach(l => {
      rows.push(['Lead Sources', l.source, 'Conversion %', l.conversionRate.toFixed(1)]);
      rows.push(['Lead Sources', l.source, 'Pipeline', String(l.pipelineValue)]);
    });
    s.topAccounts.forEach(a => rows.push(['Top Accounts', a.accountName, 'Won Revenue', String(a.wonRevenue)]));
    rows.push(['Pipeline Velocity', 'Velocity ($/day)', 'Value', String(s.velocity.velocity ?? '')]);
    rows.push(['Pipeline Velocity', 'Total Active Amount', 'Value', String(s.velocity.totalActiveAmount)]);
    rows.push(['Pipeline Velocity', 'Overall Win Rate', 'Value', String(s.velocity.winRate ?? '')]);
    rows.push(['Pipeline Velocity', 'Average Sales Cycle Days', 'Value', String(s.velocity.averageSalesCycleDays ?? '')]);
    s.forecastCategories.forEach(fc => {
      rows.push(['Forecast Category', fc.category, 'Amount', String(fc.amount)]);
      rows.push(['Forecast Category', fc.category, 'Count', String(fc.count)]);
    });

    const csv = rows
      .map(r => r.map(cell => `"${String(cell).replace(/"/g, '""')}"`).join(','))
      .join('\r\n');

    const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `crm-analytics-${s.range.key}-${new Date().toISOString().slice(0, 10)}.csv`;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    URL.revokeObjectURL(url);

    this.messageService.add({
      severity: 'success', summary: 'Report exported',
      detail: `${rows.length - 1} rows exported as CSV.`, life: 4000,
    });
  }

  // ── doughnut geometry ──────────────────────────────────────────────────────

  /**
   * Inline SVG rather than a chart library: chart.js cannot be installed here without
   * forcing past a pre-existing peer-dependency conflict in this repo, and these three
   * shapes are small enough to draw honestly.
   */
  private buildDonut(slices: FamilyRevenueSlice[]): DonutArc[] {
    const cx = 100, cy = 100, r = 80, inner = 48;
    let angle = -Math.PI / 2;

    return slices.map(s => {
      const sweep = s.share * Math.PI * 2;
      // A single slice would leave start and end points identical, producing an empty
      // path — draw it as two half arcs instead.
      if (s.share >= 0.9999) {
        const d = [
          `M ${cx} ${cy - r}`,
          `A ${r} ${r} 0 1 1 ${cx} ${cy + r}`,
          `A ${r} ${r} 0 1 1 ${cx} ${cy - r}`,
          `M ${cx} ${cy - inner}`,
          `A ${inner} ${inner} 0 1 0 ${cx} ${cy + inner}`,
          `A ${inner} ${inner} 0 1 0 ${cx} ${cy - inner}`,
          'Z',
        ].join(' ');
        angle += sweep;
        return { ...s, d };
      }
      const x1 = cx + r * Math.cos(angle);
      const y1 = cy + r * Math.sin(angle);
      const x2 = cx + r * Math.cos(angle + sweep);
      const y2 = cy + r * Math.sin(angle + sweep);
      const xi2 = cx + inner * Math.cos(angle + sweep);
      const yi2 = cy + inner * Math.sin(angle + sweep);
      const xi1 = cx + inner * Math.cos(angle);
      const yi1 = cy + inner * Math.sin(angle);
      const large = sweep > Math.PI ? 1 : 0;
      const d = [
        `M ${x1} ${y1}`,
        `A ${r} ${r} 0 ${large} 1 ${x2} ${y2}`,
        `L ${xi2} ${yi2}`,
        `A ${inner} ${inner} 0 ${large} 0 ${xi1} ${yi1}`,
        'Z',
      ].join(' ');
      angle += sweep;
      return { ...s, d };
    });
  }

  /** Bar width as a percentage of the largest value in the set. */
  barWidth(value: number, all: number[]): number {
    const max = Math.max(1, ...all);
    return Math.max(2, (value / max) * 100);
  }

  get productQuantities(): number[] {
    return (this.snapshot?.topProducts || []).map(p => p.quantitySold);
  }

  get priceBookRevenues(): number[] {
    return (this.snapshot?.priceBookPerformance || []).map(b => b.revenue);
  }

  get accountRevenues(): number[] {
    return (this.snapshot?.topAccounts || []).map(a => a.wonRevenue);
  }

  // ── cross-page navigation ──────────────────────────────────────────────────

  openProduct(row: TopProductRow): void {
    this.router.navigate(productLink(row.productId));
  }

  /** Opens the product list pre-filtered to the family, via a query param. */
  openFamily(family: string, event?: Event): void {
    event?.stopPropagation();
    this.router.navigate([PRODUCTS_URL], { queryParams: { family } });
  }

  openPriceBook(row: PriceBookPerformanceRow): void {
    this.router.navigate(['/crm/leads/price-books', row.priceBookId]);
  }

  openStage(stage: FunnelStage): void {
    this.router.navigate(['/crm/opportunities'], { queryParams: { stage: stage.stage } });
  }

  openAccount(row: TopAccountRow): void {
    if (!row.accountId) {
      // Without an id there is nothing to open; say so rather than routing to a blank
      // detail page.
      this.messageService.add({
        severity: 'warn', summary: 'No account record',
        detail: `"${row.accountName}" is only a name on the opportunity, with no account record to open.`,
        life: 5000,
      });
      return;
    }
    this.router.navigate(['/crm/leads/account-detail', row.accountId]);
  }

  trackByProduct(_: number, r: TopProductRow): string { return r.productId; }
  trackByBook(_: number, r: PriceBookPerformanceRow): string { return r.priceBookId; }
  trackByStage(_: number, r: FunnelStage): string { return r.stage; }
}
