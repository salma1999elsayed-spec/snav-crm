import { Component, EventEmitter, Injectable, Input, Output, inject } from '@angular/core';
import { CommonModule } from '@angular/common';
import { DialogModule } from 'primeng/dialog';
import { ButtonModule } from 'primeng/button';
import { MessageService } from 'primeng/api';

import { CaseApiService, caseDeleteError } from '../case-api.service';
import { ActivityAccessService } from '../../shared/activity-access.service';

/** What the dialog needs of a case: which one, its number for the question, and its owner. */
export interface DeletableCase {
  id: string;
  caseNumber?: string;
  ownerId?: string | null;
}

/**
 * Who may delete a case, as the server checks it (DeleteCase.cs): its owner, the user who opened
 * it, or an administrator. The server does not send who opened a case, so a case with no owner is
 * offered to everyone and the server decides.
 */
@Injectable({ providedIn: 'root' })
export class CaseAccessService {
  private readonly activityAccess = inject(ActivityAccessService);

  canDelete(c: DeletableCase | null | undefined): boolean {
    return !!c && this.activityAccess.canManage({ assignedToId: c.ownerId });
  }
}

/**
 * Asks before a case is deleted, then deletes it on the server (CaseApiService.delete). Used by the
 * Cases list and a contact's Cases list, so both ask the same question and handle a refusal alike.
 */
@Component({
  selector: 'crm-case-delete-dialog',
  standalone: true,
  imports: [CommonModule, DialogModule, ButtonModule],
  template: `
    <p-dialog header="Delete Case" [visible]="visible" (visibleChange)="close()" [modal]="true" [style]="{ width: '450px' }"
      [draggable]="false" [resizable]="false" [closable]="!deleting" appendTo="body" styleClass="sf-dialog delete-dialog">
      <div class="p-3 text-center" *ngIf="kase">
        <i class="pi pi-exclamation-triangle text-warning mb-3" style="font-size:2.5rem;"></i>
        <p class="m-0 fw-semibold case-delete-question">
          Are you sure you want to delete Case <strong>{{ kase.caseNumber || 'this case' }}</strong>?
        </p>
        <p class="text-muted small mt-1 mb-0">Only the case is deleted; its contact and account are kept. This action cannot be undone.</p>
        <p *ngIf="error" class="text-danger small mt-2 mb-0 case-delete-error" role="alert">
          <i class="pi pi-exclamation-circle"></i> {{ error }}
        </p>
      </div>
      <ng-template pTemplate="footer">
        <div class="flex justify-content-center gap-2 pb-2">
          <button pButton type="button" label="Cancel" class="p-button-outlined p-button-secondary px-4 border-round-xl"
            [disabled]="deleting" (click)="close()"></button>
          <button pButton type="button" label="Delete" class="p-button-danger px-4 border-round-xl case-delete-confirm"
            [loading]="deleting" [disabled]="deleting" (click)="confirm()"></button>
        </div>
      </ng-template>
    </p-dialog>
  `,
})
export class CaseDeleteDialogComponent {
  @Input() kase: DeletableCase | null = null;
  @Input() visible = false;
  @Output() visibleChange = new EventEmitter<boolean>();
  /** The id of the case the server deleted: the page showing it reads its cases again. */
  @Output() deleted = new EventEmitter<string>();

  deleting = false;
  error = '';

  private readonly caseApi = inject(CaseApiService);
  private readonly messages = inject(MessageService, { optional: true });

  confirm(): void {
    const kase = this.kase;
    if (!kase || this.deleting) { return; }
    this.deleting = true;
    this.error = '';
    this.caseApi.delete(kase.id).subscribe({
      next: () => {
        this.deleting = false;
        this.messages?.add({ severity: 'success', summary: 'Case Deleted', detail: kase.caseNumber ? `Case ${kase.caseNumber} was deleted.` : 'The case was deleted.', life: 3000 });
        this.deleted.emit(kase.id);
        this.close();
      },
      error: err => {
        this.deleting = false;
        this.error = caseDeleteError(err);
        this.messages?.add({ severity: 'error', summary: 'Case not deleted', detail: this.error, life: 6000 });
      },
    });
  }

  close(): void {
    if (this.deleting) { return; }
    this.error = '';
    this.visible = false;
    this.visibleChange.emit(false);
  }
}
