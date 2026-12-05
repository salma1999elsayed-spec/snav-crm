import { CommonModule } from '@angular/common';
import { Component, EventEmitter, Input, Output } from '@angular/core';
import { OverlayPanelModule } from 'primeng/overlaypanel';
import { cleanEmails, gmailComposeUrl, openExternalLink, outlookMailtoUrl, teamsChatUrl } from './communication-links';

/**
 * One way to reach a record's people: a main Email button with a menu for Outlook and Microsoft
 * Teams. Used on the Leads, Accounts, Contacts and Opportunities lists and detail pages.
 *
 *   <crm-communication-actions [emails]="lead.email" subject="Regarding Veynor"
 *     (compose)="openEmailDialog()"></crm-communication-actions>
 *
 * The main button emits `compose` so a page can open its own email dialog (which logs the
 * activity); with no listener it opens Outlook directly.
 */
@Component({
  selector: 'crm-communication-actions',
  standalone: true,
  imports: [CommonModule, OverlayPanelModule],
  template: `
    <div class="cca" [class.cca-compact]="compact" [attr.title]="mainDisabled ? recipientText : null">
      <button type="button" class="cca-main" (click)="onMain()" [disabled]="mainDisabled"
        [attr.aria-label]="compact ? label + ': ' + recipientText : null" [title]="recipientText">
        <i class="pi pi-envelope"></i><span *ngIf="!compact">{{ label }}</span>
      </button>
      <button type="button" class="cca-toggle" (click)="panel.toggle($event)" aria-haspopup="menu"
        [attr.aria-label]="'Gmail, Outlook and Teams options for ' + recipientText" title="Gmail, Outlook and Teams">
        <i class="pi pi-chevron-down"></i>
      </button>
    </div>

    <p-overlayPanel #panel appendTo="body" styleClass="cca-panel">
      <div class="cca-menu" role="menu">
        <div class="cca-recipients" [class.cca-none]="!hasEmail">
          <i class="pi" [ngClass]="hasEmail ? 'pi-users' : 'pi-exclamation-circle'"></i>
          <span>{{ recipientText }}</span>
        </div>

        <button type="button" role="menuitem" class="cca-item" [disabled]="!hasEmail" (click)="openGmail(); panel.hide()">
          <svg class="cca-logo" viewBox="0 0 32 32" aria-hidden="true">
            <path d="M2 8a2 2 0 0 1 2-2h24a2 2 0 0 1 2 2v16a2 2 0 0 1-2 2H4a2 2 0 0 1-2-2z" fill="#F6F6F6"/>
            <path d="M2 8l14 10L30 8" fill="none" stroke="#EA4335" stroke-width="2"/>
            <path d="M2 8v16l10-8z" fill="#4285F4"/>
            <path d="M30 8v16l-10-8z" fill="#34A853"/>
            <path d="M2 24l10-8 4 3 4-3 10 8" fill="none" stroke="#FBBC05" stroke-width="1.5"/>
          </svg>
          <span class="cca-text">
            <span class="cca-title">Gmail</span>
            <span class="cca-hint">New message in Gmail on the web</span>
          </span>
        </button>

        <button type="button" role="menuitem" class="cca-item" [disabled]="!hasEmail" (click)="openOutlook(); panel.hide()">
          <svg class="cca-logo" viewBox="0 0 32 32" aria-hidden="true">
            <rect x="11" y="6" width="19" height="20" rx="2" fill="#28A8EA"/>
            <path d="M11 13l9.5 6L30 13v11a2 2 0 0 1-2 2H13a2 2 0 0 1-2-2z" fill="#0078D4"/>
            <rect x="2" y="9" width="15" height="15" rx="2" fill="#0364B8"/>
            <ellipse cx="9.5" cy="16.5" rx="3.6" ry="4.3" fill="none" stroke="#fff" stroke-width="2"/>
          </svg>
          <span class="cca-text">
            <span class="cca-title">Outlook Desktop</span>
            <span class="cca-hint">New message in Outlook</span>
          </span>
        </button>

        <button type="button" role="menuitem" class="cca-item" [disabled]="!hasEmail" (click)="openTeams(false); panel.hide()">
          <svg class="cca-logo" viewBox="0 0 32 32" aria-hidden="true">
            <circle cx="23.5" cy="8.5" r="3.5" fill="#7B83EB"/>
            <rect x="17" y="13" width="13" height="12" rx="3" fill="#7B83EB"/>
            <circle cx="15" cy="7" r="4" fill="#5059C9"/>
            <rect x="8" y="12" width="15" height="15" rx="3" fill="#5059C9"/>
            <rect x="2" y="9" width="15" height="15" rx="2" fill="#4B53BC"/>
            <path d="M5.5 13h8v2.2h-2.8V21H8.3v-5.8H5.5z" fill="#fff"/>
          </svg>
          <span class="cca-text">
            <span class="cca-title">Microsoft Teams</span>
            <span class="cca-hint">Chat in the Teams app</span>
          </span>
        </button>

        <button type="button" role="menuitem" class="cca-item" [disabled]="!hasEmail" (click)="openTeams(true); panel.hide()">
          <i class="pi pi-globe cca-logo cca-logo-icon"></i>
          <span class="cca-text">
            <span class="cca-title">Teams on the web</span>
            <span class="cca-hint">When the Teams app is not installed</span>
          </span>
        </button>

        <button type="button" role="menuitem" class="cca-item" [disabled]="!hasEmail" (click)="copyEmails(); panel.hide()">
          <i class="pi pi-copy cca-logo cca-logo-icon"></i>
          <span class="cca-text">
            <span class="cca-title">{{ copied ? 'Copied' : 'Copy email address' + (recipients.length > 1 ? 'es' : '') }}</span>
          </span>
        </button>
      </div>
    </p-overlayPanel>
  `,
  styles: [`
    /* Sizes and colours are variables, so a toolbar can match its own buttons (see crm-activity-toolbar). */
    :host { display: inline-block; vertical-align: middle; }
    .cca { box-sizing: border-box; display: inline-flex; align-items: stretch; height: var(--cca-height, auto); border: 1px solid var(--cca-border, var(--brand-border-strong)); border-radius: var(--cca-radius, 4px); background: #fff; overflow: hidden; transition: border-color .12s ease; }
    .cca:hover { border-color: var(--cca-border-hover, var(--brand-border-strong)); }
    .cca button { border: 0; background: transparent; color: var(--brand-primary); cursor: pointer; font: inherit; transition: background-color .12s ease; }
    .cca button:hover { background: var(--cca-hover-bg, var(--brand-surface-subtle)); }
    .cca button:active { background: var(--cca-active-bg, var(--brand-surface-subtle)); }
    .cca button:focus-visible { outline: 2px solid var(--brand-primary); outline-offset: -2px; }
    .cca .cca-main:disabled { cursor: not-allowed; opacity: .5; background: transparent; }
    .cca .cca-main { display: inline-flex; align-items: center; gap: 6px; padding: var(--cca-main-padding, 6px 12px); font-size: var(--cca-font-size, 0.8125rem); font-weight: var(--cca-font-weight, 600); color: var(--cca-label-color, var(--brand-primary)); white-space: nowrap; }
    .cca-main .pi { color: var(--cca-icon-color, currentColor); font-size: var(--cca-icon-size, inherit); }
    .cca .cca-toggle { display: inline-flex; align-items: center; padding: var(--cca-toggle-padding, 6px 8px); border-left: 1px solid var(--cca-border, var(--brand-border-strong)); color: var(--cca-caret-color, var(--brand-primary)); }
    .cca-toggle .pi { font-size: 0.7rem; }
    .cca-compact .cca-main { padding: 3px 7px; }
    .cca-compact .cca-toggle { padding: 3px 5px; }
    .cca-menu { display: flex; flex-direction: column; min-width: 240px; }
    .cca-recipients { display: flex; align-items: center; gap: 6px; padding: 4px 8px 8px; font-size: 0.75rem; color: var(--brand-text-secondary); border-bottom: 1px solid var(--brand-surface-subtle); margin-bottom: 4px; max-width: 280px; word-break: break-all; }
    .cca-none { color: var(--brand-warning); }
    .cca-item { display: flex; align-items: center; gap: 10px; padding: 8px; border: 0; background: transparent; border-radius: 4px; text-align: left; cursor: pointer; font: inherit; color: var(--brand-text); }
    .cca-item:hover:not(:disabled), .cca-item:focus-visible { background: var(--brand-surface-hover); outline: none; }
    .cca-item:disabled { opacity: 0.45; cursor: not-allowed; }
    .cca-logo { width: 24px; height: 24px; flex: 0 0 24px; }
    .cca-logo-icon { font-size: 1.05rem; color: #555; display: inline-flex; align-items: center; justify-content: center; }
    .cca-text { display: flex; flex-direction: column; }
    .cca-title { font-size: 0.8125rem; font-weight: 600; }
    .cca-hint { font-size: 0.7rem; color: var(--brand-text-secondary); }
  `],
})
export class CrmCommunicationActionsComponent {
  recipients: string[] = [];
  copied = false;

  /** Who to reach: an address, several, or none. Invalid and repeated addresses are dropped. */
  @Input() set emails(value: string | readonly (string | null | undefined)[] | null | undefined) {
    this.recipients = cleanEmails(value);
  }

  /** Subject for a new Outlook message, and topic of a Teams group chat. */
  @Input() subject = '';
  /** Body for a new Outlook message. */
  @Input() body = '';
  @Input() label = 'Email';
  /** Icon-only buttons, for table rows. */
  @Input() compact = false;
  /**
   * Disables the main button while there is no valid address, so it never looks pressed for nothing.
   */
  @Input() requireEmail = false;

  /** The main button was pressed. Without a listener the main button opens Outlook instead. */
  @Output() compose = new EventEmitter<void>();

  get hasEmail(): boolean { return this.recipients.length > 0; }

  get mainDisabled(): boolean { return this.requireEmail && !this.hasEmail; }

  get recipientText(): string {
    if (!this.recipients.length) { return 'No email address'; }
    return this.recipients.length === 1 ? this.recipients[0] : `${this.recipients.length} recipients`;
  }

  onMain(): void {
    if (this.mainDisabled) { return; }
    if (this.compose.observed) {
      this.compose.emit();
    } else if (this.hasEmail) {
      this.openOutlook();
    }
  }

  openGmail(): void {
    if (!this.hasEmail) { return; }
    this.openUrl(gmailComposeUrl({ to: this.recipients, subject: this.subject, body: this.body }));
  }

  openOutlook(): void {
    if (!this.hasEmail) { return; }
    this.openUrl(outlookMailtoUrl({ to: this.recipients, subject: this.subject, body: this.body }));
  }

  openTeams(web: boolean): void {
    if (!this.hasEmail) { return; }
    this.openUrl(teamsChatUrl(this.recipients, { topic: this.subject, web }));
  }

  copyEmails(): void {
    if (!this.hasEmail || !navigator.clipboard) { return; }
    navigator.clipboard.writeText(this.recipients.join('; ')).then(() => {
      this.copied = true;
      setTimeout(() => this.copied = false, 2000);
    }).catch(() => { /* clipboard denied: nothing to undo */ });
  }

  /** Separate so tests can see where a link goes without leaving the page. */
  openUrl(url: string): void {
    openExternalLink(url);
  }
}
