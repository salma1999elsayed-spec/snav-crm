import { Component, EventEmitter, Input, OnChanges, OnDestroy, OnInit, Optional, Output, SimpleChanges } from '@angular/core';
import { CommonModule } from '@angular/common';
import { FormsModule } from '@angular/forms';
import { Subscription } from 'rxjs';
import { MessageService } from 'primeng/api';
import { ButtonModule } from 'primeng/button';
import { DialogModule } from 'primeng/dialog';
import { DropdownModule } from 'primeng/dropdown';
import { RadioButtonModule } from 'primeng/radiobutton';

import { ALREADY_A_MEMBER, AddToCampaignResult, CampaignApiService, CrmCampaignMember, campaignFailureText } from '../../campaigns/campaign.service';
import { closedCampaignReason, memberStatusesFor } from './campaign-member-status';
import { CampaignOption, CrmCampaignSelectComponent } from './crm-campaign-select.component';

/** The member statuses of a campaign with no type; each type has its own (campaign-member-status.ts). */
export const CAMPAIGN_MEMBER_STATUSES = memberStatusesFor(null);

/** A lead or contact Add to Campaign is given. A converted lead is read-only and is left out. */
export interface CampaignTargetRecord {
  id: string;
  name: string;
  readOnly?: boolean;
}

/**
 * Add to Campaign, the same from every page:
 *
 *   <crm-add-to-campaign-dialog kind="lead" [records]="campaignTargets" [(visible)]="showAddToCampaign"
 *     (added)="onAddedToCampaign($event)"></crm-add-to-campaign-dialog>
 *
 * `records` is the record of a detail page, the one row a row menu was opened on, or the ticked
 * rows of a list. Each becomes a member of the chosen campaign with the chosen status, saved on
 * the server (CampaignApiService.addMembers); one already in it keeps its status unless
 * "Overwrite" is picked. The records' memberships are read from the server when it opens.
 */
@Component({
  selector: 'crm-add-to-campaign-dialog',
  standalone: true,
  imports: [CommonModule, FormsModule, ButtonModule, DialogModule, DropdownModule, RadioButtonModule, CrmCampaignSelectComponent],
  template: `
    <p-dialog [visible]="visible" (visibleChange)="close($event)" [modal]="true" [draggable]="false"
      header="Add to Campaign" [style]="{ width: '520px' }" [breakpoints]="{ '640px': '95vw' }" appendTo="body">
      <div class="catc">
        <p class="catc-scope" *ngIf="editable.length === 1">{{ editable[0].name }}</p>
        <p class="catc-scope" *ngIf="editable.length > 1">{{ editable.length }} {{ kind }}s selected</p>

        <div class="catc-warn" *ngIf="readOnly.length">
          <i class="pi pi-lock"></i>
          <span *ngIf="!editable.length">A converted lead is read-only. Add the contact it became instead.</span>
          <span *ngIf="editable.length">{{ readOnly.length }} converted lead{{ readOnly.length > 1 ? 's are' : ' is' }} left out; add the contact{{ readOnly.length > 1 ? 's' : '' }} instead.</span>
        </div>

        <ng-container *ngIf="editable.length">
          <label class="catc-label" for="catc-campaign">Campaign <span class="text-danger">*</span></label>
          <!-- An aborted or completed campaign is listed, greyed out: it takes no new members. -->
          <!-- The shared picker: closed campaigns greyed out, "+ New Campaign" at the foot of the list. -->
          <crm-campaign-select inputId="catc-campaign" [value]="campaignId" [closedDisabled]="true" [memberOf]="memberCampaignIds"
            (campaignsLoaded)="campaigns = $event" (valueChange)="campaignId = $event; onCampaignChange()"></crm-campaign-select>

          <div class="catc-loading" *ngIf="membershipsLoading" data-test="memberships-loading">
            <i class="pi pi-spin pi-spinner"></i><span>Reading the campaigns {{ editable.length > 1 ? 'these records are' : 'this record is' }} in…</span>
          </div>
          <div class="catc-error" *ngIf="membershipsError && !membershipsLoading" role="alert" data-test="memberships-error">
            <i class="pi pi-exclamation-circle"></i>
            <span>The memberships could not be read from the server: {{ membershipsError }}
              <a href="javascript:void(0)" (click)="loadMemberships()">Try again</a></span>
          </div>

          <div class="catc-error" *ngIf="chosenClosed" role="alert">
            <i class="pi pi-ban"></i><span>{{ closedReason(chosen?.status) }} Pick another campaign.</span>
          </div>
          <!-- One lead or contact joins a campaign once (rule); its status changes in Campaign History. -->
          <div class="catc-error" *ngIf="alreadyMember && !chosenClosed" role="alert">
            <i class="pi pi-exclamation-circle"></i>
            <span>{{ alreadyMemberText }} Change its Member Status in Campaign History instead.</span>
          </div>

          <label class="catc-label" for="catc-status">Member Status <span class="text-danger" *ngIf="campaignId">*</span></label>
          <!-- The statuses are the chosen campaign's: nothing to pick until there is one. -->
          <p-dropdown inputId="catc-status" [options]="statuses" [(ngModel)]="status" [disabled]="!campaignId || chosenClosed || alreadyMember"
            [placeholder]="campaignId ? 'Select a status' : 'Select a campaign first'" appendTo="body" styleClass="w-100"></p-dropdown>

          <div class="catc-existing" *ngIf="existingCount && !chosenClosed && !alreadyMember">
            <p>{{ existingCount }} {{ existingCount > 1 ? 'are' : 'is' }} already in this campaign.</p>
            <label><p-radioButton name="catc-mode" value="keep" [(ngModel)]="mode"></p-radioButton> Keep their member status</label>
            <label><p-radioButton name="catc-mode" value="overwrite" [(ngModel)]="mode"></p-radioButton> Change it to {{ status }}</label>
          </div>
        </ng-container>
      </div>

      <ng-template pTemplate="footer">
        <button pButton type="button" label="Cancel" class="p-button-text p-button-secondary" (click)="close(false)"></button>
        <button pButton type="button" label="Add to Campaign" icon="pi pi-megaphone" [loading]="saving"
          [disabled]="!editable.length || !campaignId || !status || chosenClosed || alreadyMember || saving || membershipsLoading || !!membershipsError" (click)="save()"></button>
      </ng-template>
    </p-dialog>
  `,
  styles: [`
    .catc { display: flex; flex-direction: column; gap: 10px; }
    .catc-scope { margin: 0; font-weight: 600; }
    .catc-warn { display: flex; gap: 8px; align-items: flex-start; padding: 8px 10px; border-radius: 6px;
      background: var(--brand-warning-tint); color: var(--brand-danger); font-size: 13px; }
    .catc-label { font-size: 13px; font-weight: 600; margin-top: 4px; }
    .catc-error { display: flex; gap: 8px; align-items: flex-start; padding: 8px 10px; border-radius: 6px;
      background: var(--brand-danger-tint); color: var(--brand-danger); font-size: 13px; }
    .catc-loading { display: flex; gap: 8px; align-items: center; font-size: 12px; color: var(--brand-text-secondary); }
    .catc-existing { padding: 8px 10px; border-radius: 6px; background: var(--brand-surface-hover); font-size: 13px;
      display: flex; flex-direction: column; gap: 6px; }
    .catc-existing p { margin: 0; font-weight: 600; }
    .catc-existing label { display: flex; align-items: center; gap: 8px; cursor: pointer; }
  `],
})
export class CrmAddToCampaignDialogComponent implements OnInit, OnChanges, OnDestroy {
  @Input() kind: 'lead' | 'contact' = 'lead';
  @Input() records: CampaignTargetRecord[] = [];
  @Input() visible = false;
  @Output() visibleChange = new EventEmitter<boolean>();
  @Output() added = new EventEmitter<AddToCampaignResult>();

  /** The member statuses of the chosen campaign's type; none before a campaign is chosen. */
  get statuses(): string[] {
    const campaign = this.chosen;
    return campaign && !campaign.closed ? memberStatusesFor(campaign.type) : [];
  }

  /** The campaign picked. */
  get chosen(): { id: string; name: string; status?: string; type?: string; closed: boolean } | undefined {
    return this.campaigns.find(c => c.id === this.campaignId);
  }

  /** The campaign picked was aborted or completed (it closed while the dialog was open, say). */
  get chosenClosed(): boolean { return !!this.chosen?.closed; }

  closedReason(status: string | null | undefined): string { return closedCampaignReason(status); }
  /** Every campaign, as the picker read it from the server; `closed` (aborted or completed) ones show but cannot be picked. */
  campaigns: CampaignOption[] = [];
  campaignId: string | null = null;
  /** Empty until a campaign is chosen; then its type's first status. */
  status: string | null = null;
  mode: 'keep' | 'overwrite' = 'keep';
  existingCount = 0;
  saving = false;
  /** The records' memberships (CampaignMembers by lead or contact) are being read, or why they could not be. */
  membershipsLoading = false;
  membershipsError = '';
  private memberships: CrmCampaignMember[] = [];
  private sub?: Subscription;

  constructor(private campaignApi: CampaignApiService, @Optional() private messages: MessageService | null) {}

  get editable(): CampaignTargetRecord[] { return this.records.filter(r => !r.readOnly); }
  get readOnly(): CampaignTargetRecord[] { return this.records.filter(r => r.readOnly); }

  readonly alreadyMemberText = ALREADY_A_MEMBER;

  /** One lead or contact, already in the chosen campaign: it cannot join it again. */
  get alreadyMember(): boolean { return this.editable.length === 1 && this.existingCount > 0; }

  /** The campaigns the one lead or contact is in, tagged "Member" in the picker; read when the dialog opens. */
  memberCampaignIds = new Set<string>();

  ngOnInit(): void { }

  ngOnChanges(changes: SimpleChanges): void {
    if (changes['visible'] && this.visible) {
      // Fresh each time it opens: the records' memberships are read from the server again.
      this.campaignId = null;
      this.status = null;
      this.mode = 'keep';
      this.existingCount = 0;
      this.loadMemberships();
    }
  }

  /** Reads the campaigns the records are members of, from the server. */
  loadMemberships(): void {
    this.sub?.unsubscribe();
    const ids = this.editable.map(r => r.id);
    this.memberships = [];
    this.memberCampaignIds = new Set();
    this.membershipsError = '';
    this.membershipsLoading = true;
    this.sub = this.campaignApi.members(this.kind === 'lead' ? { leadIds: ids } : { contactIds: ids }).subscribe({
      next: list => {
        this.membershipsLoading = false;
        this.memberships = list;
        const one = this.editable.length === 1 ? this.editable[0].id : null;
        this.memberCampaignIds = new Set(one ? list.filter(m => m.contactId === one).map(m => m.campaignId) : []);
        this.countExisting();
      },
      error: err => {
        this.membershipsLoading = false;
        this.membershipsError = campaignFailureText(err, 'The server did not answer.');
      },
    });
  }

  ngOnDestroy(): void { this.sub?.unsubscribe(); }

  /**
   * A campaign was chosen: the status starts at the first step of its type's statuses (Planned:
   * being added records nothing sent yet), and how many are in it already is counted. Cleared:
   * the status empties and is disabled again.
   */
  onCampaignChange(): void {
    const statuses = this.statuses;
    this.status = statuses.length ? statuses[0] : null;
    this.mode = 'keep';
    this.countExisting();
  }

  countExisting(): void {
    const ids = new Set(this.editable.map(r => r.id));
    this.existingCount = this.campaignId
      ? this.memberships.filter(m => m.campaignId === this.campaignId && ids.has(m.contactId)).length
      : 0;
  }

  close(open: boolean): void {
    if (open || this.saving) { return; }
    this.visible = false;
    this.visibleChange.emit(false);
  }

  save(): void {
    const campaign = this.chosen;
    if (!campaign || !this.status || campaign.closed || this.alreadyMember) { return; }
    const type = this.kind === 'lead' ? 'Lead' as const : 'Contact' as const;
    this.saving = true;
    this.campaignApi.addMembers(campaign, this.editable.map(r => ({ id: r.id, name: r.name, type })), this.status,
      { overwriteStatus: this.mode === 'overwrite' }).subscribe(result => {
      this.saving = false;
      this.report(campaign.name, result);
      this.added.emit(result);
      if (!result.failed.length) { this.close(false); } else { this.loadMemberships(); }
    });
  }

  private report(campaignName: string, result: AddToCampaignResult): void {
    if (!this.messages) { return; }
    const parts = [
      result.added.length ? `${result.added.length} added` : '',
      result.updated ? `${result.updated} status${result.updated > 1 ? 'es' : ''} changed` : '',
      result.kept && this.editable.length > 1 ? `${result.kept} already a member` : '',
    ].filter(Boolean);
    if (parts.length) {
      this.messages.add({ severity: 'success', summary: 'Added to Campaign successfully', detail: `"${campaignName}": ${parts.join(', ')}.`, life: 4000 });
    }
    // Added by someone else meanwhile: the one record asked for is in the campaign already.
    if (result.kept && this.editable.length === 1 && !result.added.length) {
      this.messages.add({ severity: 'warn', summary: 'Already a member', detail: ALREADY_A_MEMBER, life: 5000 });
    }
    if (result.failed.length) {
      this.messages.add({
        severity: 'error', summary: 'Not added',
        detail: result.failed.map(f => `${f.name}: ${f.reason}`).join(' · '), life: 8000,
      });
    }
  }
}
