import { CommonModule } from '@angular/common';
import { Component, EventEmitter, Input, Output, ViewChild } from '@angular/core';
import { CrmCommunicationActionsComponent } from './crm-communication-actions.component';

/**
 * The Activity toolbar on the Lead, Contact, Account and Opportunity pages: Email (with its Outlook
 * and Teams menu), Log Call, Meeting and Task, all the same size and style.
 *
 *   <crm-activity-toolbar [emails]="lead.email" subject="Regarding Veynor"
 *     (email)="openEmailDialog()" (call)="openCallDialog()" (meeting)="openEventDialog()"
 *     (task)="openTaskDialog()"></crm-activity-toolbar>
 *
 * The row scrolls sideways when its column is too narrow, unless [wrap]="true" is set, in
 * which case it wraps onto a second line instead (better for a fixed narrow sidebar column
 * where a stray horizontal scrollbar reads as clipped content). With no `email` listener the
 * Email button opens Outlook directly.
 */
@Component({
  selector: 'crm-activity-toolbar',
  standalone: true,
  imports: [CommonModule, CrmCommunicationActionsComponent],
  template: `
    <div class="cat" [class.cat-wrap]="wrap" role="toolbar" aria-label="Activity actions">
      <crm-communication-actions label="Email" [emails]="emails" [subject]="subject" [requireEmail]="true"
        (compose)="onEmail()"></crm-communication-actions>
      <button type="button" class="cat-btn" (click)="call.emit()">
        <i class="pi pi-phone" aria-hidden="true"></i><span>Log Call</span>
      </button>
      <button type="button" class="cat-btn" (click)="meeting.emit()">
        <i class="pi pi-calendar" aria-hidden="true"></i><span>Meeting</span>
      </button>
      <button type="button" class="cat-btn" (click)="task.emit()">
        <i class="pi pi-check-square" aria-hidden="true"></i><span>Task</span>
      </button>
    </div>
  `,
  styles: [`
    :host {
      display: block;
      min-width: 0;
      /* The Email split button reads these, so it matches the buttons beside it. */
      --cca-height: 32px;
      --cca-radius: 4px;
      --cca-border: var(--brand-border-strong);
      --cca-border-hover: var(--brand-text-disabled);
      --cca-hover-bg: var(--brand-surface-subtle);
      --cca-active-bg: var(--brand-primary-tint);
      --cca-label-color: var(--brand-text);
      --cca-icon-color: var(--brand-primary);
      --cca-caret-color: var(--brand-text-secondary);
      --cca-font-size: 13px;
      --cca-font-weight: 600;
      --cca-icon-size: 14px;
      --cca-main-padding: 0 12px;
      --cca-toggle-padding: 0 9px;
    }
    .cat {
      display: flex;
      align-items: center;
      gap: 8px;
      padding: 3px;
      margin: -3px;
      overflow-x: auto;
      overscroll-behavior-x: contain;
      scrollbar-width: thin;
    }
    .cat > * { flex: 0 0 auto; }
    .cat-wrap { flex-wrap: wrap; overflow-x: visible; }
    .cat-btn {
      box-sizing: border-box;
      display: inline-flex;
      align-items: center;
      gap: 6px;
      height: var(--cca-height);
      padding: var(--cca-main-padding);
      border: 1px solid var(--cca-border);
      border-radius: var(--cca-radius);
      background: #fff;
      color: var(--cca-label-color);
      font: inherit;
      font-size: var(--cca-font-size);
      font-weight: var(--cca-font-weight);
      white-space: nowrap;
      cursor: pointer;
      transition: background-color .12s ease, border-color .12s ease, box-shadow .12s ease;
    }
    .cat-btn .pi { color: var(--cca-icon-color); font-size: var(--cca-icon-size); }
    .cat-btn:hover { background: var(--cca-hover-bg); border-color: var(--cca-border-hover); }
    .cat-btn:active { background: var(--cca-active-bg); }
    .cat-btn:focus-visible { outline: none; border-color: var(--brand-primary); box-shadow: 0 0 0 3px rgba(var(--brand-primary-rgb), .25); }
  `],
})
export class CrmActivityToolbarComponent {
  /** Who Email, Outlook and Teams reach: one address or several. */
  @Input() emails: string | readonly (string | null | undefined)[] | null | undefined;
  /** Subject for an Outlook message and topic for a Teams group chat. */
  @Input() subject = '';
  /** Wrap onto a second line instead of scrolling sideways when the column is too narrow. */
  @Input() wrap = false;

  @Output() email = new EventEmitter<void>();
  @Output() call = new EventEmitter<void>();
  @Output() meeting = new EventEmitter<void>();
  @Output() task = new EventEmitter<void>();

  @ViewChild(CrmCommunicationActionsComponent) communication?: CrmCommunicationActionsComponent;

  onEmail(): void {
    if (this.email.observed) {
      this.email.emit();
    } else {
      this.communication?.openOutlook();
    }
  }
}
