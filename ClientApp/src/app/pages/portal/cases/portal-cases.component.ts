import { Component, OnInit, inject } from '@angular/core';
import { DatePipe, NgIf } from '@angular/common';
import { RouterLink } from '@angular/router';
import { ButtonModule } from 'primeng/button';
import { MessageModule } from 'primeng/message';
import { TableModule } from 'primeng/table';
import { TagModule } from 'primeng/tag';
import { PortalCase, PortalService, portalErrorMessage } from '../portal.service';
import { prioritySeverity, statusSeverity } from '../portal-tags';

/** /portal/cases: the cases of the customer's company (or their own, without a company), newest first. */
@Component({
    selector: 'app-portal-cases',
    standalone: true,
    imports: [NgIf, DatePipe, RouterLink, ButtonModule, MessageModule, TableModule, TagModule],
    template: `
        <div class="portal-title-row">
          <h1>My cases</h1>
          <p-button label="New support request" icon="pi pi-plus" routerLink="/portal/cases/new" data-test="new-case"></p-button>
        </div>
        <p-message *ngIf="error" severity="error" [text]="error" data-test="error"></p-message>
        <p-table *ngIf="!error" [value]="cases" [loading]="loading" [paginator]="cases.length > 10" [rows]="10"
          dataKey="id" [tableStyle]="{ 'min-width': '40rem' }" data-test="cases">
          <ng-template pTemplate="header">
            <tr><th>Subject</th><th>Status</th><th>Priority</th><th>Opened</th><th>Last update</th></tr>
          </ng-template>
          <ng-template pTemplate="body" let-item>
            <tr data-test="case-row">
              <td><a [routerLink]="['/portal/cases', item.id]" data-test="case-link">{{ item.subject }}</a></td>
              <td><p-tag [value]="item.status" [severity]="statusSeverity(item.status)"></p-tag></td>
              <td><p-tag [value]="item.priority" [severity]="prioritySeverity(item.priority)"></p-tag></td>
              <td>{{ item.createdAt | date: 'mediumDate' }}</td>
              <td>{{ (item.lastModified || item.createdAt) | date: 'medium' }}</td>
            </tr>
          </ng-template>
          <ng-template pTemplate="emptymessage">
            <tr><td colspan="5" data-test="empty">No cases yet. Open a support request and it will show up here.</td></tr>
          </ng-template>
        </p-table>`,
    styles: [`.portal-title-row { display: flex; justify-content: space-between; align-items: center; gap: 1rem; flex-wrap: wrap; margin-bottom: 1rem; }
              .portal-title-row h1 { margin: 0; }`],
})
export class PortalCasesComponent implements OnInit {
    private readonly portal = inject(PortalService);

    cases: PortalCase[] = [];
    loading = true;
    error: string | null = null;
    readonly statusSeverity = statusSeverity;
    readonly prioritySeverity = prioritySeverity;

    ngOnInit(): void {
        this.portal.cases().subscribe({
            next: cases => { this.cases = cases; this.loading = false; },
            error: error => { this.error = portalErrorMessage(error, 'your cases'); this.loading = false; },
        });
    }
}
