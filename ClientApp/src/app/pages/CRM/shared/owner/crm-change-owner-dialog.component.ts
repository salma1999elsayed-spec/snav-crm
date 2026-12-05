import { Component, EventEmitter, Input, OnChanges, OnInit, Optional, Output, SimpleChanges } from '@angular/core';
import { CommonModule } from '@angular/common';
import { FormsModule } from '@angular/forms';
import { ButtonModule } from 'primeng/button';
import { CheckboxModule } from 'primeng/checkbox';
import { DialogModule } from 'primeng/dialog';
import { DropdownModule } from 'primeng/dropdown';
import { MessageService } from 'primeng/api';

import { CrmUser, CrmUsersService } from '../crm-users.service';
import { OwnedKind, OwnedRecord, OwnerChangeResult, OwnerChangeService } from './owner-change.service';

const NOUN: Record<OwnedKind, string> = { lead: 'lead', account: 'account', contact: 'contact', opportunity: 'opportunity' };

/**
 * Change Owner, the same on every list and detail page.
 *
 *   <crm-change-owner-dialog kind="account" [records]="ownerTargets" [(visible)]="showOwner"
 *     (changed)="onOwnerChanged($event)"></crm-change-owner-dialog>
 *
 * `records` is what the change applies to: the one row a row menu was opened on, the ticked rows
 * of a bulk action, or the record of a detail page. It starts on the records' current owner. A
 * converted lead is read-only and is left as it is. An account offers to take its open
 * opportunities and its contacts along; open tasks and calls always follow, on the server.
 */
@Component({
  selector: 'crm-change-owner-dialog',
  standalone: true,
  imports: [CommonModule, FormsModule, ButtonModule, CheckboxModule, DialogModule, DropdownModule],
  template: `
    <p-dialog [visible]="visible" (visibleChange)="close($event)" [modal]="true" [draggable]="false"
      [header]="header" [style]="{ width: '520px' }" [breakpoints]="{ '640px': '95vw' }" appendTo="body">
      <div class="cco">
        <p class="cco-scope" *ngIf="editable.length === 1">{{ editable[0].name }}</p>
        <p class="cco-scope" *ngIf="editable.length > 1">{{ editable.length }} {{ noun }}s selected</p>

        <div class="cco-warn" *ngIf="readOnly.length">
          <i class="pi pi-lock"></i>
          <span *ngIf="!editable.length">A converted lead is read-only, so its owner cannot change.</span>
          <span *ngIf="editable.length">{{ readOnly.length }} converted lead{{ readOnly.length > 1 ? 's are' : ' is' }} read-only and will keep {{ readOnly.length > 1 ? 'their' : 'its' }} owner.</span>
        </div>

        <ng-container *ngIf="editable.length">
          <label class="cco-label" for="cco-owner">New Owner <span class="text-danger">*</span></label>
          <p-dropdown inputId="cco-owner" [options]="users" [(ngModel)]="ownerId" optionLabel="name" optionValue="id"
            [filter]="true" filterBy="name,email" placeholder="Search users..." appendTo="body"
            styleClass="w-100" [loading]="loadingUsers" emptyMessage="No users found">
            <ng-template let-user pTemplate="item">
              <div class="cco-user">
                <span>{{ user.name }}</span>
                <small *ngIf="user.email">{{ user.email }}</small>
              </div>
            </ng-template>
          </p-dropdown>

          <div class="cco-options" *ngIf="kind === 'account'">
            <label class="cco-check">
              <p-checkbox [binary]="true" [(ngModel)]="transferOpenOpportunities"></p-checkbox>
              <span>Transfer open opportunities owned by the current owner</span>
            </label>
            <label class="cco-check">
              <p-checkbox [binary]="true" [(ngModel)]="transferContacts"></p-checkbox>
              <span>Transfer contacts owned by the current owner</span>
            </label>
          </div>

          <p class="cco-note">
            <i class="pi pi-info-circle"></i>
            Open tasks and calls the current owner has move to the new owner. Completed activities stay with whoever did them.
          </p>
        </ng-container>
      </div>

      <ng-template pTemplate="footer">
        <button pButton type="button" label="Cancel" class="p-button-text p-button-secondary" (click)="close(false)"></button>
        <button pButton type="button" label="Change Owner" icon="pi pi-user-edit" [loading]="saving"
          [disabled]="!editable.length || !ownerId || saving" (click)="save()"></button>
      </ng-template>
    </p-dialog>
  `,
  styles: [`
    .cco { display: flex; flex-direction: column; gap: 10px; }
    .cco-scope { margin: 0; font-weight: 600; color: var(--text-color, #1f2937); }
    .cco-warn { display: flex; gap: 8px; align-items: flex-start; padding: 8px 10px; border-radius: 6px;
      background: var(--brand-warning-tint); color: var(--brand-danger); font-size: 13px; }
    .cco-label { font-size: 13px; font-weight: 600; margin-top: 4px; }
    .cco-user { display: flex; flex-direction: column; }
    .cco-user small { color: var(--brand-text-secondary); }
    .cco-options { display: flex; flex-direction: column; gap: 8px; margin-top: 4px; }
    .cco-check { display: flex; gap: 8px; align-items: center; font-size: 13px; cursor: pointer; }
    .cco-note { display: flex; gap: 6px; align-items: flex-start; margin: 4px 0 0; font-size: 12px; color: var(--brand-text-secondary); }
  `],
})
export class CrmChangeOwnerDialogComponent implements OnInit, OnChanges {
  @Input() kind: OwnedKind = 'lead';
  @Input() records: OwnedRecord[] = [];
  @Input() visible = false;
  @Output() visibleChange = new EventEmitter<boolean>();
  /** After a change: what changed, what failed and why, and what moved with an account. */
  @Output() changed = new EventEmitter<OwnerChangeResult>();

  users: CrmUser[] = [];
  loadingUsers = true;
  ownerId: string | null = null;
  transferOpenOpportunities = true;
  transferContacts = true;
  saving = false;

  constructor(
    private crmUsers: CrmUsersService,
    private ownerChange: OwnerChangeService,
    @Optional() private messages: MessageService | null,
  ) {}

  get noun(): string { return NOUN[this.kind]; }
  get header(): string { return `Change ${this.noun[0].toUpperCase()}${this.noun.slice(1)} Owner`; }
  get editable(): OwnedRecord[] { return this.records.filter(r => !r.readOnly); }
  get readOnly(): OwnedRecord[] { return this.records.filter(r => r.readOnly); }

  ngOnInit(): void {
    this.crmUsers.users().subscribe(list => {
      this.users = list;
      this.loadingUsers = false;
      this.startOnCurrentOwner();
    });
  }

  ngOnChanges(changes: SimpleChanges): void {
    if ((changes['visible'] && this.visible) || changes['records']) {
      this.startOnCurrentOwner();
      this.transferOpenOpportunities = true;
      this.transferContacts = true;
    }
  }

  /**
   * The records' owner when they share one, so the dialog opens on who owns them now. Only a
   * user on the list: an owner kept as a name from before owners were users (or someone no
   * longer in HR) leaves the choice empty, rather than selecting a value no user has.
   */
  private startOnCurrentOwner(): void {
    const owners = [...new Set(this.editable.map(r => (r.ownerId || '').toLowerCase()))];
    const current = owners.length === 1 ? owners[0] : '';
    this.ownerId = (current && this.users.find(u => u.id.toLowerCase() === current)?.id) || null;
  }

  close(open: boolean): void {
    if (open || this.saving) { return; }
    this.visible = false;
    this.visibleChange.emit(false);
  }

  save(): void {
    const owner = this.users.find(u => u.id === this.ownerId);
    if (!owner) { return; }
    this.saving = true;
    this.ownerChange.changeOwner(this.kind, this.records, owner, {
      transferOpenOpportunities: this.kind === 'account' && this.transferOpenOpportunities,
      transferContacts: this.kind === 'account' && this.transferContacts,
    }).subscribe(result => {
      this.saving = false;
      this.report(result);
      this.changed.emit(result);
      if (!result.failed.length) { this.close(false); }
    });
  }

  private report(result: OwnerChangeResult): void {
    if (!this.messages) { return; }
    const n = result.changed.length;
    if (n) {
      const extra = [
        result.opportunitiesMoved ? `${result.opportunitiesMoved} open opportunit${result.opportunitiesMoved > 1 ? 'ies' : 'y'}` : '',
        result.contactsMoved ? `${result.contactsMoved} contact${result.contactsMoved > 1 ? 's' : ''}` : '',
      ].filter(Boolean).join(' and ');
      this.messages.add({
        severity: 'success', summary: 'Owner Changed',
        detail: `${n === 1 && this.editable.length === 1 ? this.editable[0].name : `${n} ${this.noun}s`} now owned by ${result.owner.name}`
          + (extra ? `, with ${extra}.` : '.'),
        life: 4000,
      });
    }
    if (result.failed.length) {
      this.messages.add({
        severity: 'error', summary: 'Owner not changed',
        detail: result.failed.map(f => `${f.name}: ${f.reason}`).join(' · '), life: 7000,
      });
    }
  }
}
