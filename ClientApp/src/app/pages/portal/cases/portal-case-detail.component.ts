import { Component, OnInit, inject } from '@angular/core';
import { DatePipe, NgIf } from '@angular/common';
import { HttpErrorResponse } from '@angular/common/http';
import { ActivatedRoute, RouterLink } from '@angular/router';
import { CardModule } from 'primeng/card';
import { MessageModule } from 'primeng/message';
import { SkeletonModule } from 'primeng/skeleton';
import { TagModule } from 'primeng/tag';
import { PortalCase, PortalService, portalErrorMessage } from '../portal.service';
import { prioritySeverity, statusSeverity } from '../portal-tags';

/**
 * /portal/cases/:id. A case that is not the customer's (or does not exist) is a 404 from the API, shown as "not
 * found", never as "not allowed": the portal does not reveal other customers' records. ?created=1: just opened.
 */
@Component({
    selector: 'app-portal-case-detail',
    standalone: true,
    imports: [NgIf, DatePipe, RouterLink, CardModule, MessageModule, SkeletonModule, TagModule],
    template: `
        <a routerLink="/portal/cases" class="portal-back" data-test="back"><i class="pi pi-arrow-left" aria-hidden="true"></i> My cases</a>
        <p-message *ngIf="created && item" severity="success" data-test="created"
          text="Your request was received. We will get back to you here and by e-mail."></p-message>
        <ng-container *ngIf="notFound">
          <h1>Case not found</h1>
          <p data-test="not-found">This case does not exist or is not one of your company's cases.</p>
        </ng-container>
        <p-message *ngIf="error" severity="error" [text]="error" data-test="error"></p-message>
        <p-skeleton *ngIf="!item && !notFound && !error" height="12rem" data-test="loading"></p-skeleton>
        <ng-container *ngIf="item">
          <h1 data-test="subject">{{ item.subject }}</h1>
          <p-card>
            <div class="portal-case-meta">
              <span>Status <p-tag [value]="item.status" [severity]="statusSeverity(item.status)" data-test="status"></p-tag></span>
              <span>Priority <p-tag [value]="item.priority" [severity]="prioritySeverity(item.priority)" data-test="priority"></p-tag></span>
              <span>Opened {{ item.createdAt | date: 'medium' }}</span>
              <span *ngIf="item.lastModified">Updated {{ item.lastModified | date: 'medium' }}</span>
            </div>
            <h2 class="portal-case-h2">Description</h2>
            <p class="portal-case-description" data-test="description">{{ item.description || 'No description.' }}</p>
          </p-card>
        </ng-container>`,
    styles: [`
        .portal-back { display: inline-flex; gap: .4rem; align-items: center; margin-bottom: 1rem; text-decoration: none; }
        .portal-case-meta { display: flex; flex-wrap: wrap; gap: 1rem 1.5rem; align-items: center; margin-bottom: 1rem; color: var(--text-color-secondary, var(--brand-text-secondary)); }
        .portal-case-h2 { font-size: 1rem; margin: 0 0 .5rem; }
        .portal-case-description { white-space: pre-wrap; margin: 0; }
        :host ::ng-deep .p-message { width: 100%; justify-content: flex-start; margin-bottom: 1rem; }
    `],
})
export class PortalCaseDetailComponent implements OnInit {
    private readonly portal = inject(PortalService);
    private readonly route = inject(ActivatedRoute);

    item: PortalCase | null = null;
    notFound = false;
    error: string | null = null;
    created = false;
    readonly statusSeverity = statusSeverity;
    readonly prioritySeverity = prioritySeverity;

    ngOnInit(): void {
        const id = this.route.snapshot.paramMap.get('id') ?? '';
        this.created = this.route.snapshot.queryParamMap.get('created') === '1';
        this.portal.getCase(id).subscribe({
            next: item => this.item = item,
            error: (error: unknown) => {
                if (error instanceof HttpErrorResponse && (error.status === 404 || error.status === 400)) {
                    this.notFound = true;
                } else {
                    this.error = portalErrorMessage(error, 'this case');
                }
            },
        });
    }
}
