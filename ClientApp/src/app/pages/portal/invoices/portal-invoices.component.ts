import { Component, OnInit, inject } from '@angular/core';
import { CurrencyPipe, DatePipe, DecimalPipe, NgIf } from '@angular/common';
import { MessageModule } from 'primeng/message';
import { TableModule } from 'primeng/table';
import { PortalInvoice, PortalService, portalErrorMessage } from '../portal.service';

/** /portal/invoices: the company's invoices, newest first (read only). */
@Component({
    selector: 'app-portal-invoices',
    standalone: true,
    imports: [NgIf, DatePipe, CurrencyPipe, DecimalPipe, MessageModule, TableModule],
    template: `
        <h1>My invoices</h1>
        <p-message *ngIf="error" severity="error" [text]="error" data-test="error"></p-message>
        <p-table *ngIf="!error" [value]="invoices" [loading]="loading" [paginator]="invoices.length > 10" [rows]="10"
          dataKey="id" [tableStyle]="{ 'min-width': '36rem' }" data-test="invoices">
          <ng-template pTemplate="header">
            <tr><th>Invoice</th><th>Date</th><th>Due</th><th class="text-end">Amount</th></tr>
          </ng-template>
          <ng-template pTemplate="body" let-invoice>
            <tr data-test="invoice-row">
              <td data-test="invoice-number">{{ invoice.invoiceNumber }}</td>
              <td>{{ invoice.invoiceDate | date: 'mediumDate' }}</td>
              <td>{{ invoice.dueDate | date: 'mediumDate' }}</td>
              <td class="text-end" data-test="invoice-amount">
                {{ invoice.currency ? (invoice.totalAmount | currency: invoice.currency : 'code') : (invoice.totalAmount | number: '1.2-2') }}
              </td>
            </tr>
          </ng-template>
          <ng-template pTemplate="emptymessage">
            <tr><td colspan="4" data-test="empty">No invoices yet.</td></tr>
          </ng-template>
        </p-table>`,
})
export class PortalInvoicesComponent implements OnInit {
    private readonly portal = inject(PortalService);

    invoices: PortalInvoice[] = [];
    loading = true;
    error: string | null = null;

    ngOnInit(): void {
        this.portal.invoices().subscribe({
            next: invoices => { this.invoices = invoices; this.loading = false; },
            error: error => { this.error = portalErrorMessage(error, 'your invoices'); this.loading = false; },
        });
    }
}
