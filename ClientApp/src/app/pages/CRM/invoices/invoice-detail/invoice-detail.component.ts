import { CommonModule } from '@angular/common';
import { Component, OnDestroy, OnInit } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { ActivatedRoute, RouterModule } from '@angular/router';
import { MessageService } from 'primeng/api';
import { ButtonModule } from 'primeng/button';
import { DialogModule } from 'primeng/dialog';
import { InputTextModule } from 'primeng/inputtext';
import { ToastModule } from 'primeng/toast';
import { Subscription } from 'rxjs';
import { finalize } from 'rxjs/operators';
import { catalogErrorText } from '../../products/catalog.service';
import { formatQuoteMoney } from '../../quotes/quote-ui';
import { toIsoDate } from '../../quotes/quote.service';
import { Invoice, PAYMENT_METHODS } from '../invoice.models';
import { invoiceStatus, paymentStatusStyle } from '../invoice-ui';
import { InvoiceService, validatePayment } from '../invoice.service';
import { invoiceDocument } from '../invoice-pdf';
import { SalesDocumentOutcome, printSalesDocument, saveSalesDocument } from '../../shared/sales-document-pdf';
import { CrmDatePipe } from '../../shared/crm-date.pipe';

@Component({
  selector: 'app-invoice-detail',
  standalone: true,
  imports: [CrmDatePipe, CommonModule, FormsModule, RouterModule, ButtonModule, DialogModule, InputTextModule, ToastModule],
  providers: [MessageService],
  templateUrl: './invoice-detail.component.html',
  styleUrls: ['../../quotes/quote-shared.scss'],
})
export class InvoiceDetailComponent implements OnInit, OnDestroy {

  readonly statusStyle = paymentStatusStyle;
  readonly invoiceStatus = invoiceStatus;
  readonly methods = PAYMENT_METHODS;

  invoiceId = '';
  invoice: Invoice | null = null;
  /** The invoice is being read from the server, and why it could not be ('' when it was). */
  loading = false;
  loadError = '';
  /** The server answered (with the invoice, or with none). */
  loaded = false;

  // ── Record Payment ─────────────────────────────────────────────────────────
  displayPayment = false;
  paymentSubmitted = false;
  paymentError = '';
  /** The payment is on its way to the server: Record Payment waits for it. */
  savingPayment = false;
  paymentDraft: { amount: number | null; paymentDate: string; method: string; reference: string } =
    { amount: null, paymentDate: '', method: 'Bank Transfer', reference: '' };
  today = toIsoDate(new Date());

  private subs: Subscription[] = [];
  private loadSub?: Subscription;

  constructor(
    private route: ActivatedRoute,
    private invoiceService: InvoiceService,
    private messageService: MessageService,
  ) { }

  ngOnInit(): void {
    this.subs.push(this.route.paramMap.subscribe(params => {
      const id = params.get('id') || '';
      if (id !== this.invoiceId) {
        this.invoice = null;
        this.loaded = false;
        this.displayPayment = false;
      }
      this.invoiceId = id;
      this.load();
    }));
  }

  ngOnDestroy(): void {
    this.subs.forEach(s => s.unsubscribe());
    this.loadSub?.unsubscribe();
  }

  /**
   * Reads the invoice, its lines and payments from the server.
   * A failure says why and offers Try again; the page never shows an older copy.
   */
  load(): void {
    const id = this.invoiceId;
    this.loadSub?.unsubscribe();
    this.loading = true;
    this.loadError = '';
    this.loadSub = this.invoiceService.getById(id).pipe(finalize(() => { this.loading = false; })).subscribe({
      next: invoice => {
        if (id !== this.invoiceId) { return; }
        this.invoice = invoice;
        this.loaded = true;
      },
      error: err => {
        if (id !== this.invoiceId) { return; }
        this.invoice = null;
        this.loadError = catalogErrorText(err);
      },
    });
  }

  get paidPercent(): number {
    const inv = this.invoice;
    return inv && inv.totalAmount > 0 ? Math.min(100, Math.round((inv.amountPaid / inv.totalAmount) * 100)) : 100;
  }

  openPayment(): void {
    const inv = this.invoice;
    if (!inv) { return; }
    this.today = toIsoDate(new Date());
    this.paymentDraft = { amount: inv.balanceDue, paymentDate: this.today, method: 'Bank Transfer', reference: '' };
    this.paymentSubmitted = false;
    this.paymentError = '';
    this.displayPayment = true;
  }

  /** What the server will check too, shown as the user types. */
  get paymentValidation(): string | null {
    return this.invoice ? validatePayment(this.paymentDraft, this.invoice, this.today) : null;
  }

  /** Records the payment on the server; the page then shows the invoice as the server answered (paid, balance, status). */
  recordPayment(): void {
    this.paymentSubmitted = true;
    this.paymentError = '';
    const inv = this.invoice;
    if (!inv || this.paymentValidation || this.savingPayment) { return; }

    this.savingPayment = true;
    const amount = Number(this.paymentDraft.amount);
    this.invoiceService.recordPayment(inv, this.paymentDraft, this.today).pipe(finalize(() => { this.savingPayment = false; })).subscribe(result => {
      if (!result.ok) {
        this.paymentError = result.message;
        return;
      }
      this.displayPayment = false;
      const updated = result.value;
      this.invoice = updated;
      const paid = formatQuoteMoney(amount, updated.currency);
      this.messageService.add(updated.paymentStatus === 'Paid'
        ? { severity: 'success', summary: 'Paid in full', detail: `${paid} recorded. ${updated.invoiceNumber} is fully paid.`, life: 5000 }
        : {
          severity: 'success', summary: 'Payment recorded',
          detail: `${paid} recorded. Balance due ${formatQuoteMoney(updated.balanceDue, updated.currency)}.`, life: 5000,
        });
    });
  }

  // ── PDF ────────────────────────────────────────────────────────────────────

  async downloadPdf(): Promise<void> {
    const invoice = this.invoice;
    if (!invoice) { return; }
    this.pdfOutcome(await saveSalesDocument(invoiceDocument(invoice), `${invoice.invoiceNumber}.pdf`));
  }

  /** Opens the same document in the browser's PDF viewer, which prints it as generated. */
  async openPrintView(): Promise<void> {
    const invoice = this.invoice;
    if (!invoice) { return; }
    this.pdfOutcome(await printSalesDocument(invoiceDocument(invoice)));
  }

  private pdfOutcome(outcome: SalesDocumentOutcome): void {
    if (outcome === 'blocked') {
      this.messageService.add({
        severity: 'warn', summary: 'Pop-up blocked',
        detail: 'Allow pop-ups for this site to open the print view, or use Generate PDF instead.', life: 7000,
      });
    } else if (outcome === 'failed') {
      this.messageService.add({
        severity: 'error', summary: 'PDF failed', detail: 'The invoice document could not be generated.', life: 5000,
      });
    }
  }

  trackById(_: number, item: { id: string }): string { return item.id; }
}
