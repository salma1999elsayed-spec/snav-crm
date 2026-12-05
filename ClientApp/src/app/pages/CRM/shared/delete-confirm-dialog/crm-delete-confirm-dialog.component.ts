import { Component, EventEmitter, Input, Output } from '@angular/core';
import { CommonModule } from '@angular/common';
import { DialogModule } from 'primeng/dialog';
import { ButtonModule } from 'primeng/button';

/**
 * "Are you sure you want to delete <record>?" before a list deletes anything: the same question,
 * look and buttons as the Leads, Contacts and Accounts delete dialogs. The page deletes on
 * (confirmed) and closes the dialog when the server answers; [busy] keeps it open meanwhile.
 */
@Component({
  selector: 'crm-delete-confirm-dialog',
  standalone: true,
  imports: [CommonModule, DialogModule, ButtonModule],
  template: `
    <p-dialog header="Delete" [visible]="visible" (visibleChange)="close()" [modal]="true" [style]="{ width: '450px' }"
      [draggable]="false" [resizable]="false" [closable]="!busy" appendTo="body" styleClass="sf-dialog delete-dialog">
      <div class="p-3 text-center">
        <i class="pi pi-exclamation-triangle text-warning mb-3" style="font-size:2.5rem;"></i>
        <p class="m-0 fw-semibold crm-delete-question">Are you sure you want to delete <strong>{{ record }}</strong>?</p>
        <p class="text-muted small mt-1 mb-0">This action cannot be undone.</p>
      </div>
      <ng-template pTemplate="footer">
        <div class="flex justify-content-center gap-2 pb-2">
          <button pButton type="button" label="Cancel" class="p-button-outlined p-button-secondary px-4 border-round-xl"
            [disabled]="busy" (click)="close()"></button>
          <button pButton type="button" label="Delete" class="p-button-danger px-4 border-round-xl crm-delete-confirm"
            [loading]="busy" [disabled]="busy" (click)="confirmed.emit()"></button>
        </div>
      </ng-template>
    </p-dialog>
  `,
})
export class CrmDeleteConfirmDialogComponent {
  /** What is deleted, as the question names it: "Contract CTR-00012", "3 opportunities". */
  @Input() record = 'this record';
  @Input() visible = false;
  @Input() busy = false;
  @Output() visibleChange = new EventEmitter<boolean>();
  @Output() confirmed = new EventEmitter<void>();

  close(): void {
    if (this.busy) { return; }
    this.visible = false;
    this.visibleChange.emit(false);
  }
}
