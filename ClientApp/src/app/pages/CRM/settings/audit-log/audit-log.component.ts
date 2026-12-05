import { Component, OnDestroy, inject } from '@angular/core';
import { DatePipe, NgFor, NgIf } from '@angular/common';
import { FormsModule } from '@angular/forms';
import { Subscription } from 'rxjs';
import { ButtonModule } from 'primeng/button';
import { CalendarModule } from 'primeng/calendar';
import { DropdownModule } from 'primeng/dropdown';
import { InputTextModule } from 'primeng/inputtext';
import { MessageModule } from 'primeng/message';
import { TableLazyLoadEvent, TableModule } from 'primeng/table';
import { TagModule } from 'primeng/tag';
import {
    AUDIT_ACTIONS, AuditLogFilter, AuditLogItem, AuditLogService, FileDownloader, auditErrorMessage,
} from './audit-log.service';

/** What the filter form holds; `to` is a day the admin picks and includes (the API's `to` is exclusive). */
export interface AuditLogForm {
    from: Date | null;
    to: Date | null;
    action: string | null;
    actorId: string;
    entityName: string;
    entityId: string;
}

const emptyForm = (): AuditLogForm => ({ from: null, to: null, action: null, actorId: '', entityName: '', entityId: '' });

/** The API filter of a form: from the start of the "from" day to the end of the "to" day (local time). */
export function filterOf(form: AuditLogForm): AuditLogFilter {
    const startOf = (day: Date) => new Date(day.getFullYear(), day.getMonth(), day.getDate());
    const dayAfter = (day: Date) => new Date(day.getFullYear(), day.getMonth(), day.getDate() + 1);
    return {
        from: form.from ? startOf(form.from) : null,
        to: form.to ? dayAfter(form.to) : null,
        action: form.action,
        actorId: form.actorId,
        entityName: form.entityName,
        entityId: form.entityId,
    };
}

const ACTION_LABELS: Record<string, string> = { LoginFailed: 'Login failed' };

/**
 * /crm/settings/audit-log (CRM.Admin, adminGuard): the workspace's audit log, newest first, with filters, paging and
 * a CSV export of the filtered rows.
 */
@Component({
    selector: 'app-audit-log',
    standalone: true,
    imports: [NgIf, NgFor, DatePipe, FormsModule, ButtonModule, CalendarModule, DropdownModule, InputTextModule, MessageModule,
        TableModule, TagModule],
    template: `
        <div class="audit-log">
          <div class="audit-log-title">
            <div>
              <h1>Audit log</h1>
              <p class="audit-log-hint">Every change to records, sign-ins and exports in this workspace. Rows cannot be edited or deleted.</p>
            </div>
            <p-button label="Export CSV" icon="pi pi-download" [loading]="exporting" (onClick)="exportCsv()"
              data-test="export"></p-button>
          </div>

          <form class="audit-log-filters" (ngSubmit)="apply()" data-test="filters">
            <div class="audit-log-field">
              <label for="audit-from">From</label>
              <p-calendar inputId="audit-from" name="from" [(ngModel)]="form.from" dateFormat="yy-mm-dd" [showIcon]="true"
                [showButtonBar]="true" placeholder="Any date"></p-calendar>
            </div>
            <div class="audit-log-field">
              <label for="audit-to">To (including)</label>
              <p-calendar inputId="audit-to" name="to" [(ngModel)]="form.to" dateFormat="yy-mm-dd" [showIcon]="true"
                [showButtonBar]="true" placeholder="Any date"></p-calendar>
            </div>
            <div class="audit-log-field">
              <label for="audit-action">Action</label>
              <p-dropdown inputId="audit-action" name="action" [(ngModel)]="form.action" [options]="actionOptions"
                optionLabel="label" optionValue="value" placeholder="Any action" [showClear]="true"></p-dropdown>
            </div>
            <div class="audit-log-field">
              <label for="audit-actor">Actor id</label>
              <input pInputText id="audit-actor" name="actorId" [(ngModel)]="form.actorId" placeholder="User id" />
            </div>
            <div class="audit-log-field">
              <label for="audit-entity">Record type</label>
              <input pInputText id="audit-entity" name="entityName" [(ngModel)]="form.entityName" placeholder="e.g. Account" />
            </div>
            <div class="audit-log-field">
              <label for="audit-entity-id">Record id</label>
              <input pInputText id="audit-entity-id" name="entityId" [(ngModel)]="form.entityId" />
            </div>
            <div class="audit-log-buttons">
              <p-button type="submit" label="Apply" icon="pi pi-filter" data-test="apply"></p-button>
              <p-button type="button" label="Clear" severity="secondary" [text]="true" (onClick)="clear()" data-test="clear"></p-button>
            </div>
          </form>

          <p-message *ngIf="exportError" severity="error" [text]="exportError" data-test="export-error"></p-message>
          <p-message *ngIf="error" severity="error" [text]="error" data-test="error"></p-message>

          <p-table [value]="rows" [lazy]="true" (onLazyLoad)="onLazyLoad($event)" [loading]="loading" dataKey="id"
            [paginator]="true" [rows]="pageSize" [first]="first" [totalRecords]="totalRecords"
            [rowsPerPageOptions]="pageSizes" [showCurrentPageReport]="true"
            currentPageReportTemplate="{first}–{last} of {totalRecords}" [tableStyle]="{ 'min-width': '60rem' }"
            data-test="audit-table">
            <ng-template pTemplate="header">
              <tr><th>When</th><th>Action</th><th>Actor</th><th>IP address</th><th>Record</th><th>Changes</th></tr>
            </ng-template>
            <ng-template pTemplate="body" let-row>
              <tr data-test="audit-row">
                <td class="audit-log-nowrap">{{ row.createdAt | date: 'medium' }}</td>
                <td><p-tag [value]="actionLabel(row.action)" [severity]="actionSeverity(row.action)"></p-tag></td>
                <td>
                  <div data-test="actor">{{ actorLabel(row) }}</div>
                  <small class="audit-log-muted">{{ row.actorType }}<ng-container *ngIf="row.actorEmail && row.actorName"> · {{ row.actorEmail }}</ng-container></small>
                </td>
                <td>{{ row.ipAddress || '—' }}</td>
                <td>
                  <div>{{ row.entityName || '—' }}</div>
                  <small *ngIf="row.entityId" class="audit-log-muted audit-log-id">{{ row.entityId }}</small>
                </td>
                <td>
                  <ul *ngIf="row.changes.length" class="audit-log-changes" data-test="changes">
                    <li *ngFor="let change of row.changes">
                      <span class="audit-log-field-name">{{ change.field }}</span>:
                      <ng-container *ngIf="change.old !== null"><span class="audit-log-old">{{ change.old }}</span> → </ng-container>
                      <span>{{ change.new ?? '(empty)' }}</span>
                    </li>
                  </ul>
                  <span *ngIf="!row.changes.length" class="audit-log-muted">—</span>
                </td>
              </tr>
            </ng-template>
            <ng-template pTemplate="emptymessage">
              <tr><td colspan="6" data-test="empty">No audit rows match these filters.</td></tr>
            </ng-template>
          </p-table>
        </div>`,
    styles: [`
        .audit-log-title { display: flex; justify-content: space-between; align-items: flex-start; gap: 1rem; flex-wrap: wrap; margin-bottom: 1rem; }
        .audit-log-title h1 { margin: 0 0 .25rem; }
        .audit-log-hint, .audit-log-muted { color: var(--text-color-secondary, var(--brand-text-secondary)); }
        .audit-log-hint { margin: 0; }
        .audit-log-filters { display: flex; flex-wrap: wrap; gap: .75rem 1rem; align-items: flex-end; margin-bottom: 1rem; }
        .audit-log-field { display: flex; flex-direction: column; gap: .25rem; min-width: 11rem; }
        .audit-log-field label { font-weight: 600; font-size: .875rem; }
        .audit-log-buttons { display: flex; gap: .5rem; }
        .audit-log-nowrap { white-space: nowrap; }
        .audit-log-id { word-break: break-all; }
        .audit-log-changes { margin: 0; padding-left: 1rem; max-width: 32rem; }
        .audit-log-changes li { overflow-wrap: anywhere; }
        .audit-log-field-name { font-weight: 600; }
        .audit-log-old { text-decoration: line-through; color: var(--text-color-secondary, var(--brand-text-secondary)); }
        p-message { display: block; margin-bottom: 1rem; }`],
})
export class AuditLogComponent implements OnDestroy {
    private readonly audit = inject(AuditLogService);
    private readonly downloader = inject(FileDownloader);
    private loadSubscription?: Subscription;

    readonly pageSizes = [25, 50, 100, 200];
    readonly actionOptions = AUDIT_ACTIONS.map(value => ({ value, label: ACTION_LABELS[value] ?? value }));

    form: AuditLogForm = emptyForm();
    /** The filters the table shows (and the export uses): the form's, as of the last Apply. */
    applied: AuditLogFilter = filterOf(emptyForm());

    rows: AuditLogItem[] = [];
    totalRecords = 0;
    pageSize = 50;
    first = 0;
    loading = true;
    error: string | null = null;
    exporting = false;
    exportError: string | null = null;

    /** The table asks for a page (on start, on paging and on a page-size change). */
    onLazyLoad(event: TableLazyLoadEvent): void {
        this.pageSize = event.rows || this.pageSize;
        this.first = event.first ?? 0;
        this.load();
    }

    apply(): void {
        this.applied = filterOf(this.form);
        this.first = 0;
        this.load();
    }

    clear(): void {
        this.form = emptyForm();
        this.apply();
    }

    exportCsv(): void {
        this.exporting = true;
        this.exportError = null;
        this.audit.export(this.applied).subscribe({
            next: file => {
                this.downloader.save(file.blob, file.fileName);
                this.exporting = false;
            },
            error: async error => {
                this.exportError = await auditErrorMessage(error, 'the export');
                this.exporting = false;
            },
        });
    }

    actorLabel(row: AuditLogItem): string {
        return row.actorName || row.actorEmail || row.actorId || 'System';
    }

    actionLabel(action: string): string {
        return ACTION_LABELS[action] ?? action;
    }

    actionSeverity(action: string): 'success' | 'info' | 'warning' | 'danger' | 'secondary' {
        switch (action) {
            case 'Create': return 'success';
            case 'Update': return 'info';
            case 'Delete': case 'LoginFailed': return 'danger';
            case 'Export': return 'warning';
            default: return 'secondary';
        }
    }

    ngOnDestroy(): void {
        this.loadSubscription?.unsubscribe();
    }

    private load(): void {
        this.loadSubscription?.unsubscribe(); // only the latest request counts
        this.loading = true;
        this.error = null;
        const pageIndex = Math.floor(this.first / this.pageSize) + 1;
        this.loadSubscription = this.audit.page(this.applied, pageIndex, this.pageSize).subscribe({
            next: page => {
                this.rows = page.items;
                this.totalRecords = page.totalItems;
                this.loading = false;
            },
            error: async error => {
                this.rows = [];
                this.totalRecords = 0;
                this.error = await auditErrorMessage(error);
                this.loading = false;
            },
        });
    }
}
