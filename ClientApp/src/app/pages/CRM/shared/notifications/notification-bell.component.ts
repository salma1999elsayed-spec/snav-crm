import { CommonModule } from '@angular/common';
import { Component, DestroyRef, OnInit, ViewChild, inject } from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { Router } from '@angular/router';
import { OverlayPanel, OverlayPanelModule } from 'primeng/overlaypanel';
import { interval } from 'rxjs';

import { CrmNotification, NotificationService, notificationLink } from './notification.service';
import { CrmDatePipe } from '../crm-date.pipe';

/** How often the unread count is re-read while the CRM is open. */
const POLL_MS = 60_000;

/**
 * The CRM's notification bell: the unread count, and on click the user's notifications, newest
 * first. Opening one marks it read and goes to its record.
 */
@Component({
  selector: 'crm-notification-bell',
  standalone: true,
  imports: [CrmDatePipe, CommonModule, OverlayPanelModule],
  template: `
    <button type="button" class="bell" (click)="open($event)" [attr.aria-label]="'Notifications, ' + (unread$ | async) + ' unread'"
      title="Notifications">
      <i class="pi pi-bell"></i>
      <span *ngIf="(unread$ | async) as count" class="badge">{{ count > 99 ? '99+' : count }}</span>
    </button>
    <p-overlayPanel #panel styleClass="crm-notification-panel" appendTo="body">
      <div class="panel">
        <div class="head">
          <span>Notifications</span>
          <label class="unread-only"><input type="checkbox" [checked]="unreadOnly" (change)="toggleUnreadOnly()" /> Unread only</label>
        </div>
        <div *ngIf="loading" class="empty"><i class="pi pi-spin pi-spinner"></i></div>
        <div *ngIf="!loading && !items.length" class="empty">No notifications.</div>
        <button type="button" *ngFor="let n of items" class="item" [class.unread]="!n.isRead" (click)="openItem(n)">
          <span class="dot" aria-hidden="true"></span>
          <span class="text">
            <span class="title">{{ n.title }}</span>
            <span class="body" *ngIf="n.body">{{ n.body }}</span>
            <span class="when">{{ n.createdAt | crmDate:'MMM d, h:mm a' }}</span>
          </span>
        </button>
      </div>
    </p-overlayPanel>
  `,
  styles: [`
    :host { display: inline-flex; align-items: center; }
    .bell { position: relative; border: 0; background: transparent; cursor: pointer; padding: 6px 8px; border-radius: 6px; color: var(--brand-text-secondary); font-size: 1.05rem; }
    .bell:hover { background: var(--brand-surface-subtle); }
    .badge { position: absolute; top: 0; right: 0; min-width: 16px; height: 16px; padding: 0 4px; border-radius: 8px;
      background: var(--brand-danger); color: #fff; font-size: 10px; line-height: 16px; font-weight: 600; text-align: center; }
    .panel { width: min(360px, calc(100vw - 32px)); max-height: 420px; overflow-y: auto; }
    .head { display: flex; justify-content: space-between; align-items: center; padding: 4px 4px 8px; border-bottom: 1px solid var(--brand-border); font-weight: 600; }
    .unread-only { font-weight: 400; font-size: 12px; color: var(--brand-text-muted); display: flex; gap: 4px; align-items: center; cursor: pointer; }
    .empty { padding: 20px; text-align: center; color: var(--brand-text-muted); font-size: 13px; }
    .item { display: flex; gap: 8px; width: 100%; text-align: left; border: 0; background: transparent; padding: 10px 4px; border-bottom: 1px solid var(--brand-surface-subtle); cursor: pointer; }
    .item:hover { background: var(--brand-surface-hover); }
    .dot { flex: none; width: 8px; height: 8px; margin-top: 6px; border-radius: 50%; background: transparent; }
    .item.unread .dot { background: var(--brand-primary); }
    .text { display: flex; flex-direction: column; gap: 2px; min-width: 0; }
    .title { font-size: 13px; color: var(--brand-text); }
    .item.unread .title { font-weight: 600; }
    .body { font-size: 12px; color: var(--brand-text-secondary); overflow-wrap: anywhere; }
    .when { font-size: 11px; color: var(--brand-text-disabled); }
  `],
})
export class NotificationBellComponent implements OnInit {
  @ViewChild('panel') panel!: OverlayPanel;

  private readonly notifications = inject(NotificationService);
  private readonly router = inject(Router);
  private readonly destroyRef = inject(DestroyRef);

  readonly unread$ = this.notifications.unreadCount$;
  items: CrmNotification[] = [];
  loading = false;
  unreadOnly = false;

  ngOnInit(): void {
    this.notifications.refreshUnreadCount();
    interval(POLL_MS).pipe(takeUntilDestroyed(this.destroyRef)).subscribe(() => this.notifications.refreshUnreadCount());
  }

  open(event: Event): void {
    this.panel.toggle(event);
    this.load();
  }

  toggleUnreadOnly(): void {
    this.unreadOnly = !this.unreadOnly;
    this.load();
  }

  openItem(n: CrmNotification): void {
    this.notifications.markRead(n);
    const link = notificationLink(n);
    if (link) {
      this.panel.hide();
      this.router.navigate(link);
    }
  }

  private load(): void {
    this.loading = true;
    this.notifications.list(this.unreadOnly).pipe(takeUntilDestroyed(this.destroyRef)).subscribe(list => {
      this.items = list;
      this.loading = false;
      this.notifications.refreshUnreadCount();
    });
  }
}
