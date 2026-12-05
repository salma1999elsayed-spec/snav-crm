import { CommonModule } from '@angular/common';
import { Component, OnDestroy, OnInit, inject } from '@angular/core';
import { ActivatedRoute, Router, RouterModule } from '@angular/router';
import { ConfirmationService, MessageService } from 'primeng/api';
import { ButtonModule } from 'primeng/button';
import { ConfirmDialogModule } from 'primeng/confirmdialog';
import { ToastModule } from 'primeng/toast';
import { Subscription } from 'rxjs';
import { finalize } from 'rxjs/operators';
import { Contract } from '../../contracts/contract.models';
import { ContractService, contractReadError } from '../../contracts/contract.service';
import { Invoice } from '../../invoices/invoice.models';
import { paymentStatusStyle } from '../../invoices/invoice-ui';
import { InvoiceService } from '../../invoices/invoice.service';
import { CatalogService, catalogErrorText } from '../../products/catalog.service';
import { Order, OrderResult, OrderStatus } from '../order.models';
import { orderStatusStyle } from '../order-ui';
import { OrderService, allowedNextOrderStatuses } from '../order.service';
import { orderDocument } from '../order-pdf';
import { SalesDocumentOutcome, printSalesDocument, saveSalesDocument } from '../../shared/sales-document-pdf';
import { CrmDatePipe } from '../../shared/crm-date.pipe';

@Component({
  selector: 'app-order-detail',
  standalone: true,
  imports: [CrmDatePipe, CommonModule, RouterModule, ButtonModule, ConfirmDialogModule, ToastModule],
  providers: [ConfirmationService, MessageService],
  templateUrl: './order-detail.component.html',
  styleUrls: ['../../quotes/quote-shared.scss'],
})
export class OrderDetailComponent implements OnInit, OnDestroy {
  readonly statusStyle = orderStatusStyle;
  readonly paymentStyle = paymentStatusStyle;

  orderId = '';
  order: Order | null = null;
  /** The order is being read from the server, and why it could not be ('' when it was). */
  loading = false;
  loadError = '';
  /** The server answered (with the order, or with none). */
  loaded = false;

  invoices: Invoice[] = [];
  /** The order's invoices are being read, and why they could not be. */
  invoicesLoading = false;
  invoicesError = '';

  /** The order's price book, named from the catalogue ('' until read, or when it cannot be). */
  priceBookName = '';

  /** A write is on its way to the server: its buttons wait for it. */
  generatingInvoice = false;
  changingStatus = false;
  savingContract = false;

  private subs: Subscription[] = [];
  private loadSub?: Subscription;
  private invoicesSub?: Subscription;
  private contractsSub?: Subscription;
  private related = new Subscription();

  constructor(
    private route: ActivatedRoute,
    private router: Router,
    private orderService: OrderService,
    private invoiceService: InvoiceService,
    private confirmationService: ConfirmationService,
    private messageService: MessageService,
    private contractService: ContractService,
    private catalog: CatalogService,
  ) { }

  ngOnInit(): void {
    this.subs.push(this.route.paramMap.subscribe(params => {
      const id = params.get('id') || '';
      if (id !== this.orderId) {
        this.order = null;
        this.loaded = false;
      }
      this.orderId = id;
      this.load();
    }));
  }

  ngOnDestroy(): void {
    this.subs.forEach(s => s.unsubscribe());
    this.loadSub?.unsubscribe();
    this.invoicesSub?.unsubscribe();
    this.contractsSub?.unsubscribe();
    this.related.unsubscribe();
  }

  /**
   * Reads the order and its lines from the server, then its
   * invoices, its contracts and its price book's name. A failure says why and offers Try again; the page never shows
   * an older copy.
   */
  load(): void {
    const id = this.orderId;
    this.loadSub?.unsubscribe();
    this.loading = true;
    this.loadError = '';
    this.loadSub = this.orderService.getById(id).pipe(finalize(() => { this.loading = false; })).subscribe({
      next: order => {
        if (id !== this.orderId) { return; }
        this.order = order;
        this.loaded = true;
        this.loadRelated(order);
      },
      error: err => {
        if (id !== this.orderId) { return; }
        this.order = null;
        this.loadError = catalogErrorText(err);
      },
    });
  }

  private loadRelated(order: Order | null): void {
    this.related.unsubscribe();
    this.related = new Subscription();
    this.invoices = [];
    this.contract = null;
    this.contractChoices = [];
    this.contractsError = '';
    this.priceBookName = '';
    if (!order) { return; }
    this.loadInvoices();
    this.loadContracts();
    if (order.priceBookId) {
      this.related.add(this.catalog.pricebook(order.priceBookId).subscribe({
        next: book => { this.priceBookName = book?.name ?? ''; },
        // Without its name the price book is still linked.
        error: () => { this.priceBookName = ''; },
      }));
    }
  }

  /** The order's invoices, as the server lists them. */
  loadInvoices(): void {
    const order = this.order;
    this.invoicesSub?.unsubscribe();
    this.invoicesError = '';
    if (!order) { return; }
    this.invoicesLoading = true;
    this.invoicesSub = this.invoiceService.listForOrder(order.id).pipe(finalize(() => { this.invoicesLoading = false; })).subscribe({
      next: list => { if (this.order?.id === order.id) { this.invoices = list; } },
      error: err => {
        if (this.order?.id !== order.id) { return; }
        this.invoices = [];
        this.invoicesError = catalogErrorText(err);
      },
    });
  }

  // ── contract ───────────────────────────────────────────────────────────────

  /** The contract the order is under, if any. */
  contract: Contract | null = null;
  /** What a Draft order can be placed under: the account's Activated contracts covering the order date. */
  contractChoices: Contract[] = [];
  /** The account's contracts are being read, and why they could not be ('' when they were). */
  contractsLoading = false;
  contractsError = '';

  /** The order's account's contracts only (its contract and the ones it could move to), not every contract. */
  loadContracts(): void {
    const order = this.order;
    this.contractsSub?.unsubscribe();
    this.contractsError = '';
    if (!order?.accountId) { return; }
    this.contractsLoading = true;
    this.contractsSub = this.contractService.listForAccount(order.accountId).pipe(finalize(() => { this.contractsLoading = false; })).subscribe({
      next: () => this.showContracts(),
      error: err => {
        this.contract = null;
        this.contractChoices = [];
        this.contractsError = contractReadError(err);
      },
    });
  }

  private showContracts(): void {
    const order = this.order;
    if (!order) { return; }
    this.contract = order.contractId ? this.contractService.getSnapshot(order.contractId) : null;
    this.contractChoices = this.orderService.contractChoices(order);
  }

  isChoice(id: string): boolean {
    return this.contractChoices.some(c => c.id === id);
  }

  chooseContract(contractId: string, select?: HTMLSelectElement): void {
    const order = this.order;
    if (!order || this.savingContract) { return; }
    this.savingContract = true;
    this.orderService.setContract(order, contractId || null).pipe(finalize(() => { this.savingContract = false; })).subscribe(result => {
      if (!result.ok) {
        // The choice goes back to what the server holds.
        if (select) { select.value = order.contractId || ''; }
        this.messageService.add({ severity: 'warn', summary: 'Contract not changed', detail: result.message, life: 6000 });
        return;
      }
      this.order = result.value;
      this.showContracts();
      const chosen = result.value.contractId ? this.contractService.getSnapshot(result.value.contractId) : null;
      this.messageService.add({
        severity: 'success', summary: 'Contract updated',
        detail: chosen ? `${order.orderNumber} is under ${chosen.contractNumber}.` : `${order.orderNumber} is not under a contract.`,
      });
    });
  }

  get nextStatuses(): OrderStatus[] {
    return this.order ? allowedNextOrderStatuses(this.order.status) : [];
  }

  get invoice(): Invoice | null {
    return this.invoices[0] ?? null;
  }

  /** Activated or Fulfilled, and not invoiced yet (as the server lists the order's invoices). */
  get canGenerateInvoice(): boolean {
    return !!this.order && (this.order.status === 'Activated' || this.order.status === 'Fulfilled')
      && !this.invoice && !this.invoicesLoading && !this.invoicesError;
  }

  get canCancel(): boolean {
    return this.nextStatuses.includes('Cancelled') && !this.invoice && !this.invoicesLoading;
  }

  /** The Invoices card with none to list. It points to Generate Invoice only where the page offers it. */
  get noInvoicesText(): string {
    const order = this.order;
    if (order?.status !== 'Activated' && order?.status !== 'Fulfilled') { return 'Orders are invoiced once they are activated.'; }
    return 'Not invoiced yet. Use Generate Invoice to bill this order.';
  }

  activate(): void {
    this.move('Activated', 'Order activated', 'It can now be fulfilled and invoiced.');
  }

  markFulfilled(): void {
    this.move('Fulfilled', 'Order fulfilled', 'Every product on it has been delivered.');
  }

  confirmCancel(): void {
    const order = this.order;
    if (!order) { return; }
    this.confirmationService.confirm({
      header: 'Cancel order',
      message: `Cancel ${order.orderNumber}? A cancelled order cannot be reactivated, but a new order can be created for "${order.opportunityName}".`,
      icon: 'pi pi-exclamation-triangle',
      acceptLabel: 'Cancel Order',
      rejectLabel: 'Keep Order',
      acceptButtonStyleClass: 'p-button-danger',
      accept: () => this.move('Cancelled', 'Order cancelled', ''),
    });
  }

  /** Moves the order on, on the server; the page then shows the order as the server answered. */
  private move(to: OrderStatus, summary: string, detail: string): void {
    const order = this.order;
    if (!order || this.changingStatus) { return; }
    this.changingStatus = true;
    this.orderService.changeStatus(order, to).pipe(finalize(() => { this.changingStatus = false; })).subscribe((result: OrderResult) => {
      if (!result.ok) {
        this.messageService.add({ severity: 'error', summary: 'Status not changed', detail: result.message, life: 6000 });
        return;
      }
      this.order = result.value;
      this.showContracts();
      this.messageService.add({
        severity: to === 'Cancelled' ? 'info' : 'success', summary,
        detail: `${order.orderNumber} is now ${result.value.status}.${detail ? ' ' + detail : ''}`, life: 4000,
      });
    });
  }

  generateInvoice(): void {
    const order = this.order;
    if (!order || this.generatingInvoice) { return; }
    this.generatingInvoice = true;
    this.invoiceService.generateFromOrder(order.id).pipe(finalize(() => { this.generatingInvoice = false; })).subscribe(result => {
      if (!result.ok) {
        this.messageService.add({ severity: 'warn', summary: 'Invoice not generated', detail: result.message, life: 6000 });
        return;
      }
      // The new invoice's page is the confirmation; a toast here would die with this view.
      this.router.navigate(['/crm/invoices', result.value.id]);
    });
  }

  // ── PDF ────────────────────────────────────────────────────────────────────

  async downloadPdf(): Promise<void> {
    const order = this.order;
    if (!order) { return; }
    this.pdfOutcome(await saveSalesDocument(orderDocument(order, this.priceBookName), `${order.orderNumber}.pdf`));
  }

  /** Opens the same document in the browser's PDF viewer, which prints it as generated. */
  async openPrintView(): Promise<void> {
    const order = this.order;
    if (!order) { return; }
    this.pdfOutcome(await printSalesDocument(orderDocument(order, this.priceBookName)));
  }

  private pdfOutcome(outcome: SalesDocumentOutcome): void {
    if (outcome === 'blocked') {
      this.messageService.add({
        severity: 'warn', summary: 'Pop-up blocked',
        detail: 'Allow pop-ups for this site to open the print view, or use Generate PDF instead.', life: 7000,
      });
    } else if (outcome === 'failed') {
      this.messageService.add({
        severity: 'error', summary: 'PDF failed', detail: 'The order document could not be generated.', life: 5000,
      });
    }
  }

  trackById(_: number, item: { id: string }): string { return item.id; }
}
