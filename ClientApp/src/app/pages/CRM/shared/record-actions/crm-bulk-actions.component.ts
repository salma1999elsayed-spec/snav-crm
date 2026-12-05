import { CommonModule } from '@angular/common';
import { Component, EventEmitter, Input, Output } from '@angular/core';
import { TooltipModule } from 'primeng/tooltip';
import { noPermissionHint } from '../record-access';

/**
 * A table's toolbar actions, the same on every CRM list: New | Change Owner | Change Status | Delete, then the
 * module's own (Import, Send Email, Assign Label...) projected after them. Change Owner, Change Status and Delete
 * act on the selected rows: always there, closed until a row is selected or without the permission, and say why.
 */
@Component({
  selector: 'crm-bulk-actions',
  standalone: true,
  imports: [CommonModule, TooltipModule],
  template: `
    <div class="header-actions crm-bulk-actions" data-test="bulk-actions">
      <span class="crm-bulk-count" *ngIf="selectedCount > 0" data-test="bulk-count">{{ selectedCount }} selected</span>
      <button *ngIf="showNew" type="button" class="btn-primary" data-test="bulk-new" [disabled]="!canCreate"
        [pTooltip]="canCreate ? '' : 'You do not have permission to create ' + records + '.'" tooltipPosition="bottom"
        (click)="createNew.emit()">{{ newLabel }}</button>
      <span class="crm-bulk-hint" [pTooltip]="hint(canUpdate, 'edit')" tooltipPosition="bottom">
        <button type="button" class="btn-secondary" data-test="bulk-change-owner" [disabled]="!selectedCount || !canUpdate"
          (click)="changeOwner.emit()">Change Owner</button>
      </span>
      <span class="crm-bulk-hint" *ngIf="statusLabel" [pTooltip]="hint(canUpdate, 'edit')" tooltipPosition="bottom">
        <button type="button" class="btn-secondary" data-test="bulk-change-status" [disabled]="!selectedCount || !canUpdate"
          (click)="changeStatus.emit()">{{ statusLabel }}</button>
      </span>
      <span class="crm-bulk-hint" [pTooltip]="hint(canDelete, 'delete')" tooltipPosition="bottom">
        <button type="button" class="btn-danger" data-test="bulk-delete" [disabled]="!selectedCount || !canDelete"
          (click)="delete.emit()">Delete</button>
      </span>
      <span class="crm-bulk-divider" aria-hidden="true"></span>
      <ng-content></ng-content>
    </div>
  `,
  styleUrls: ['./crm-bulk-actions.component.scss'],
})
export class CrmBulkActionsComponent {
  /** "leads", "contacts"...: names the records in a hint. */
  @Input() records = 'records';
  @Input() selectedCount = 0;
  @Input() newLabel = 'New';
  @Input() showNew = true;
  @Input() canCreate = true;
  /** Update: Change Owner and Change Status. */
  @Input() canUpdate = true;
  @Input() canDelete = true;
  /** Null for a module whose records have no status: no Change Status. */
  @Input() statusLabel: string | null = 'Change Status';

  @Output() createNew = new EventEmitter<void>();
  @Output() changeOwner = new EventEmitter<void>();
  @Output() changeStatus = new EventEmitter<void>();
  @Output() delete = new EventEmitter<void>();

  /** Why a bulk action is closed: the permission first, then the selection. */
  hint(allowed: boolean, action: 'edit' | 'delete'): string {
    if (!allowed) { return noPermissionHint(action, this.records); }
    return this.selectedCount ? '' : `Select one or more ${this.records} first.`;
  }
}
