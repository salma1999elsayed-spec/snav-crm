import { CommonModule } from '@angular/common';
import { Component, EventEmitter, Input, Output } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { MessageService, SharedModule } from 'primeng/api';
import { ButtonModule } from 'primeng/button';
import { DialogModule } from 'primeng/dialog';
import { DropdownModule } from 'primeng/dropdown';

import { extractApiErrorMessage } from '../../accounts/accounts.service';
import {
  CONTACT_STATUS_DESCRIPTIONS, CONTACT_STATUS_OPTIONS, ContactStatus, STATUS_DETAILS_MAX, contactStatusOf, contactStatusReasons,
} from './contact-status';
import { ContactStatusBadgeComponent } from './contact-status-badge.component';
import { ContactStatusResult, ContactStatusService } from './contact-status.service';

/** The contact whose status changes: its id, name, account and current status. */
export interface ContactStatusTarget {
  id: string;
  name: string;
  account?: string | null;
  status?: string | null;
}

/**
 * Change Contact Status, the one way a contact's status changes (it replaces Mark as Left Company,
 * Deactivate and Reactivate): Active, Inactive or Left Company. Inactive and Left Company need a
 * Reason, each from its own list, and take optional Details (up to 500 characters); Active needs
 * neither and brings the contact back with its history. Saves, says how it went, and hands the
 * result to the page so its row or header updates at once.
 */
@Component({
  selector: 'crm-contact-status-dialog',
  standalone: true,
  imports: [CommonModule, FormsModule, ButtonModule, DialogModule, DropdownModule, SharedModule, ContactStatusBadgeComponent],
  template: `
    <p-dialog header="Change Contact Status" [visible]="visible" (visibleChange)="close($event)" (onShow)="reset()"
      [modal]="true" [style]="{ width: 'min(500px, calc(100vw - 32px))' }" [draggable]="false" appendTo="body">
      <div class="who" *ngIf="contact">
        <div class="who-name">
          {{ contact.name || 'This contact' }}
          <crm-contact-status-badge [status]="current"></crm-contact-status-badge>
        </div>
        <div class="who-account"><i class="pi pi-building"></i>{{ contact.account || 'No account' }}</div>
      </div>

      <label class="field-label" for="contact-status">Contact Status <span class="req">*</span></label>
      <p-dropdown inputId="contact-status" [options]="statusOptions" [(ngModel)]="status" optionLabel="label" optionValue="value"
        (onChange)="onStatusChange()" styleClass="w-100" appendTo="body"></p-dropdown>
      <small class="field-help">{{ description }}</small>

      <ng-container *ngIf="status !== 'Active'">
        <label class="field-label" for="contact-status-reason">Reason <span class="req">*</span></label>
        <p-dropdown inputId="contact-status-reason" [options]="reasons" [(ngModel)]="reason" placeholder="Choose a reason"
          styleClass="w-100" appendTo="body"></p-dropdown>

        <label class="field-label" for="contact-status-details">Details</label>
        <textarea id="contact-status-details" rows="3" [(ngModel)]="details" [maxlength]="detailsMax"
          placeholder="Optional"></textarea>
        <small class="field-help text-end">{{ details.length }}/{{ detailsMax }}</small>
      </ng-container>

      <div class="note" *ngIf="status === 'Active' && current !== 'Active'">
        <i class="pi pi-replay"></i>
        Reactivating brings the contact back to the default list. Its activities, campaigns and history, including
        this change, stay as they are.
      </div>

      <div class="error" *ngIf="error">{{ error }}</div>

      <ng-template pTemplate="footer">
        <button pButton type="button" class="p-button-text" label="Cancel" [disabled]="saving" (click)="close(false)"></button>
        <button pButton type="button" class="p-button-primary" label="Save" [disabled]="!canSave || saving"
          [loading]="saving" (click)="save()"></button>
      </ng-template>
    </p-dialog>
  `,
  styles: [`
    .who { padding: 10px 12px; margin-bottom: 4px; background: var(--brand-surface-hover); border: 1px solid var(--brand-border); border-radius: 6px; }
    .who-name { display: flex; align-items: center; gap: 8px; flex-wrap: wrap; font-weight: 600; color: var(--brand-text); }
    .who-account { margin-top: 2px; font-size: 12px; color: var(--brand-text-secondary); }
    .who-account i { font-size: 11px; margin-right: 4px; }
    .field-label { display: block; margin: 12px 0 4px; font-size: 12px; font-weight: 600; color: var(--brand-text); }
    .field-help { display: block; margin-top: 4px; font-size: 12px; color: var(--brand-text-secondary); }
    .text-end { text-align: right; }
    .req { color: var(--brand-danger); }
    textarea { width: 100%; padding: 6px 8px; border: 1px solid var(--brand-border-strong); border-radius: 4px; font: inherit; resize: vertical; }
    .note { margin-top: 12px; padding: 8px 10px; font-size: 13px; color: #1e5a96; background: #eef6ff; border: 1px solid #c7dffa; border-radius: 6px; }
    .note i { margin-right: 6px; }
    .error { margin-top: 10px; color: var(--brand-danger); font-size: 13px; }
  `],
})
export class ContactStatusDialogComponent {
  @Input() visible = false;
  @Output() visibleChange = new EventEmitter<boolean>();
  @Input() contact: ContactStatusTarget | null = null;
  /** The contact's new status, once the server saved it. */
  @Output() changed = new EventEmitter<ContactStatusResult>();

  readonly statusOptions = CONTACT_STATUS_OPTIONS;
  readonly detailsMax = STATUS_DETAILS_MAX;
  status: ContactStatus = 'Active';
  reason = '';
  details = '';
  saving = false;
  error = '';

  constructor(private statuses: ContactStatusService, private messages: MessageService) { }

  get current(): ContactStatus { return contactStatusOf(this.contact?.status); }
  get reasons(): string[] { return contactStatusReasons(this.status); }
  get description(): string { return CONTACT_STATUS_DESCRIPTIONS[this.status]; }

  /** A new status, or a new reason or details for the one it has; Inactive and Left Company need the reason. */
  get canSave(): boolean {
    if (!this.contact?.id) { return false; }
    if (this.status === 'Active') { return this.current !== 'Active'; }
    return !!this.reason && this.details.length <= this.detailsMax;
  }

  reset(): void {
    this.status = this.current;
    this.reason = '';
    this.details = '';
    this.error = '';
    this.saving = false;
  }

  /** Each status has its own reasons: one chosen for another status no longer applies. */
  onStatusChange(): void {
    if (!this.reasons.includes(this.reason)) { this.reason = ''; }
    this.error = '';
  }

  close(visible: boolean): void {
    if (!visible && this.saving) { return; }
    this.visibleChange.emit(visible);
  }

  save(): void {
    const contact = this.contact;
    if (!contact || !this.canSave || this.saving) { return; }
    const status = this.status;
    const reactivating = status === 'Active' && this.current !== 'Active';
    this.saving = true;
    this.error = '';
    this.statuses.change(contact.id, status, status === 'Active' ? null : this.reason, status === 'Active' ? null : this.details).subscribe({
      next: result => {
        this.saving = false;
        this.changed.emit(result);
        this.visibleChange.emit(false);
        const name = contact.name || 'The contact';
        this.messages.add({ severity: 'success', summary: reactivating ? 'Contact Reactivated' : 'Status Changed', detail: `${name} is now ${status}.`, life: 4000 });
      },
      error: err => {
        this.saving = false;
        this.error = extractApiErrorMessage(err, 'The server did not save the status.');
        this.messages.add({ severity: 'error', summary: 'Status not changed', detail: this.error, life: 6000 });
      },
    });
  }
}
