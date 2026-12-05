import { CommonModule } from '@angular/common';
import { Component, EventEmitter, Input, Output } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { ButtonModule } from 'primeng/button';
import { DialogModule } from 'primeng/dialog';
import { DropdownModule } from 'primeng/dropdown';
import { InputTextareaModule } from 'primeng/inputtextarea';
import { Observable, from, of } from 'rxjs';
import { catchError, concatMap, map, toArray } from 'rxjs/operators';
import { SharedModule } from 'primeng/api';
import { extractApiErrorMessage } from '../../accounts/accounts.service';

/** A status Change Status offers; one that needs a reason asks for it (a lead's Unqualified, an inactive contact). */
export interface BulkStatusOption {
  label: string;
  value: string;
  needsReason?: boolean;
}

/** What a bulk change did: the records saved, and those refused with the server's reason. */
export interface BulkStatusOutcome {
  status: string;
  saved: string[];
  failed: { id: string; name: string; message: string }[];
}

/**
 * Change Status for the selected rows of any CRM table. Each record goes through the module's own single-record
 * change (`apply`), one after another, so the server's rules hold for each; one refused does not stop the rest,
 * and the dialog then lists which were not changed and why.
 */
@Component({
  selector: 'crm-bulk-status-dialog',
  standalone: true,
  imports: [CommonModule, FormsModule, ButtonModule, DialogModule, DropdownModule, InputTextareaModule, SharedModule],
  template: `
    <p-dialog [header]="title" [visible]="visible" (visibleChange)="close()" [modal]="true" [style]="{ width: '460px' }"
      [draggable]="false" appendTo="body">
      <ng-container *ngIf="!outcome; else result">
        <p class="small text-muted mb-3" data-test="bulk-status-count">
          {{ ids.length }} {{ ids.length === 1 ? recordLabel : records }} selected.
        </p>
        <label class="form-label small fw-bold">{{ fieldLabel }}</label>
        <p-dropdown [options]="options" optionLabel="label" optionValue="value" [(ngModel)]="status"
          placeholder="Choose a status" styleClass="w-100" appendTo="body" data-test="bulk-status-choice"></p-dropdown>
        <div *ngIf="needsReason" class="mt-3">
          <label class="form-label small fw-bold">Reason</label>
          <textarea pInputTextarea rows="3" class="w-100" [(ngModel)]="reason" data-test="bulk-status-reason"
            placeholder="Why, for every selected record"></textarea>
        </div>
        <p class="small text-muted mt-3 mb-0" *ngIf="note">{{ note }}</p>
      </ng-container>
      <ng-template #result>
        <p class="mb-2" data-test="bulk-status-result">
          {{ outcome!.saved.length }} of {{ outcome!.saved.length + outcome!.failed.length }} moved to "{{ outcome!.status }}".
        </p>
        <ul class="small mb-0 ps-3" *ngIf="outcome!.failed.length">
          <li *ngFor="let f of outcome!.failed"><strong>{{ f.name }}</strong>: {{ f.message }}</li>
        </ul>
      </ng-template>
      <ng-template pTemplate="footer">
        <ng-container *ngIf="!outcome; else closeOnly">
          <button pButton type="button" class="p-button-text" label="Cancel" [disabled]="saving" (click)="close()"></button>
          <button pButton type="button" label="Save" data-test="bulk-status-save" [loading]="saving"
            [disabled]="!canSave" (click)="save()"></button>
        </ng-container>
        <ng-template #closeOnly>
          <button pButton type="button" label="Close" (click)="close()"></button>
        </ng-template>
      </ng-template>
    </p-dialog>
  `,
})
export class CrmBulkStatusDialogComponent {
  @Input() visible = false;
  @Output() visibleChange = new EventEmitter<boolean>();

  @Input() title = 'Change Status';
  @Input() fieldLabel = 'New status';
  /** "lead" / "leads". */
  @Input() recordLabel = 'record';
  @Input() records = 'records';
  @Input() options: BulkStatusOption[] = [];
  /** A line under the choice, e.g. which statuses are left to the record page. */
  @Input() note = '';
  @Input() ids: string[] = [];
  /** The selected records' names, for the list of those not changed. */
  @Input() names: Record<string, string> = {};
  /** The module's single-record change. */
  @Input() apply!: (id: string, status: string, reason: string | null) => Observable<unknown>;

  /** After every record was tried: the page re-reads or updates its rows. */
  @Output() done = new EventEmitter<BulkStatusOutcome>();

  status = '';
  reason = '';
  saving = false;
  outcome: BulkStatusOutcome | null = null;

  get needsReason(): boolean {
    return !!this.options.find(o => o.value === this.status)?.needsReason;
  }

  get canSave(): boolean {
    return !this.saving && !!this.status && this.ids.length > 0 && (!this.needsReason || !!this.reason.trim());
  }

  save(): void {
    if (!this.canSave) { return; }
    const status = this.status;
    const reason = this.needsReason ? this.reason.trim() : null;
    this.saving = true;
    from(this.ids).pipe(
      concatMap(id => this.apply(id, status, reason).pipe(
        map(() => ({ id, ok: true, message: '' })),
        catchError(err => of({ id, ok: false, message: extractApiErrorMessage(err, 'Not saved.') })),
      )),
      toArray(),
    ).subscribe(results => {
      this.saving = false;
      const outcome: BulkStatusOutcome = {
        status,
        saved: results.filter(r => r.ok).map(r => r.id),
        failed: results.filter(r => !r.ok).map(r => ({ id: r.id, name: this.names[r.id] || r.id, message: r.message })),
      };
      this.done.emit(outcome);
      // All saved: nothing to read, so the dialog closes; otherwise it stays to say which were not.
      if (outcome.failed.length) { this.outcome = outcome; } else { this.close(); }
    });
  }

  close(): void {
    if (this.saving) { return; }
    this.status = '';
    this.reason = '';
    this.outcome = null;
    this.visibleChange.emit(false);
  }
}
