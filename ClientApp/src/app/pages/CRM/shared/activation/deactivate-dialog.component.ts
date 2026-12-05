import { CommonModule } from '@angular/common';
import { Component, EventEmitter, Input, Output } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { ButtonModule } from 'primeng/button';
import { DialogModule } from 'primeng/dialog';
import { DropdownModule } from 'primeng/dropdown';
import { SharedModule } from 'primeng/api';

import { DEACTIVATION_REASON_MAX, deactivationReason } from './record-activation.service';

/** What the user confirmed: the reason as it is to be sent. */
export interface DeactivateChoice {
  reason: string;
}

/**
 * Asks why a record is being deactivated: one of the given reasons, with optional details, or
 * "Other" with the reason typed out. The caller does the saving and closes the dialog.
 */
@Component({
  selector: 'crm-deactivate-dialog',
  standalone: true,
  imports: [CommonModule, FormsModule, ButtonModule, DialogModule, DropdownModule, SharedModule],
  template: `
    <p-dialog [header]="title" [visible]="visible" (visibleChange)="visibleChange.emit($event)" (onShow)="reset()"
      [modal]="true" [style]="{ width: 'min(460px, calc(100vw - 32px))' }" [draggable]="false" appendTo="body">
      <p class="hint">{{ hint }}</p>

      <label class="field-label" for="deactivate-reason">Reason <span class="req">*</span></label>
      <p-dropdown inputId="deactivate-reason" [options]="reasons" [(ngModel)]="choice" placeholder="Choose a reason"
        styleClass="w-100" appendTo="body"></p-dropdown>

      <label class="field-label" for="deactivate-details">{{ choice === 'Other' ? 'Reason' : 'Details' }}
        <span class="req" *ngIf="choice === 'Other'">*</span></label>
      <textarea id="deactivate-details" rows="3" [(ngModel)]="details" [maxlength]="max"
        [placeholder]="choice === 'Other' ? 'Why is it being deactivated?' : 'Optional'"></textarea>

      <div class="error" *ngIf="error">{{ error }}</div>

      <ng-template pTemplate="footer">
        <button pButton type="button" class="p-button-text" label="Cancel" (click)="visibleChange.emit(false)"></button>
        <button pButton type="button" class="p-button-danger" [label]="confirmLabel" [disabled]="!reason || saving"
          [loading]="saving" (click)="confirmed.emit({ reason: reason! })"></button>
      </ng-template>
    </p-dialog>
  `,
  styles: [`
    .hint { margin: 0 0 12px; color: var(--brand-text-secondary); font-size: 13px; }
    .field-label { display: block; margin: 12px 0 4px; font-size: 12px; font-weight: 600; color: var(--brand-text); }
    .req { color: var(--brand-danger); }
    textarea { width: 100%; padding: 6px 8px; border: 1px solid var(--brand-border-strong); border-radius: 4px; font: inherit; resize: vertical; }
    .error { margin-top: 10px; color: var(--brand-danger); font-size: 13px; }
  `],
})
export class DeactivateDialogComponent {
  @Input() visible = false;
  @Output() visibleChange = new EventEmitter<boolean>();
  @Input() title = 'Deactivate';
  @Input() hint = '';
  @Input() confirmLabel = 'Deactivate';
  @Input() reasons: string[] = [];
  /** Set by the caller while it saves, and the server's message when it could not. */
  @Input() saving = false;
  @Input() error = '';
  @Output() confirmed = new EventEmitter<DeactivateChoice>();

  readonly max = DEACTIVATION_REASON_MAX;
  choice = '';
  details = '';

  get reason(): string | null { return this.choice ? deactivationReason(this.choice, this.details) : null; }

  reset(): void {
    this.choice = '';
    this.details = '';
  }
}
