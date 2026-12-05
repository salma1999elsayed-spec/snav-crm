import { Component, Input, OnChanges, OnDestroy, Optional, SimpleChanges } from '@angular/core';
import { CommonModule } from '@angular/common';
import { FormsModule } from '@angular/forms';
import { RouterModule } from '@angular/router';
import { Subscription, map, switchMap } from 'rxjs';
import { MessageService } from 'primeng/api';
import { DropdownModule } from 'primeng/dropdown';
import { TooltipModule } from 'primeng/tooltip';

import { CampaignApiService, CampaignDto, CrmCampaignMember, campaignFailureText } from '../../campaigns/campaign.service';
import { CampaignTargetRecord, CrmAddToCampaignDialogComponent } from './crm-add-to-campaign-dialog.component';
import { hasResponded, memberStatusesFor } from './campaign-member-status';
import { CrmDatePipe } from '../crm-date.pipe';

/** How long "Saved" stays beside a status the server took. */
const SAVED_FLASH_MS = 2000;

/**
 * Campaign History on a lead or contact page as the standard related list: every campaign the
 * record is a member of, however it got there (this page, a list's Add to Campaign, the
 * campaign's own page, an import or the lead it was converted from).
 *
 * Each campaign shows its name, its Member Status (changed in place) and Member Since. Changes go
 * straight to the server (CRMCampaignMembers) and show once it has them: while one is on its way
 * the row says so, a refused one goes back to what the server has, with the reason. Read from the
 * server when the page opens (a loader while it waits, the reason with Try again when it cannot),
 * and again after each change here, so what other users did shows here too.
 *
 *   <crm-campaign-history kind="lead" [recordId]="leadId" [recordName]="leadName" [readOnly]="isConverted">
 */
@Component({
  selector: 'crm-campaign-history',
  standalone: true,
  imports: [CrmDatePipe, CommonModule, FormsModule, RouterModule, DropdownModule, TooltipModule, CrmAddToCampaignDialogComponent],
  template: `
    <!-- An SLDS related-list card: the header with its count and action, a tile per campaign, a footer. -->
    <section class="cch" aria-labelledby="cch-title">
      <header class="cch-head">
        <span class="cch-head-icon" aria-hidden="true"><i class="pi pi-megaphone"></i></span>
        <h3 class="cch-title" id="cch-title">Campaign History <span class="cch-count" *ngIf="!loading && !error">({{ members.length }})</span></h3>
        <button *ngIf="!readOnly" type="button" class="cch-btn" [disabled]="loading" (click)="openAdd()">Add to Campaign</button>
      </header>

      <div *ngIf="loading" class="cch-empty" data-test="campaign-history-loading">
        <i class="pi pi-spin pi-spinner" aria-hidden="true"></i>
        <span>Loading campaign history…</span>
      </div>
      <div *ngIf="error && !loading" class="cch-empty cch-error" role="alert" data-test="campaign-history-error">
        <span>The campaign history could not be read from the server: {{ error }}</span>
        <button type="button" class="cch-link" (click)="load()">Try again</button>
      </div>

      <ul class="cch-list" *ngIf="!loading && !error && members.length">
        <li *ngFor="let m of shown; trackBy: trackById" class="cch-tile" [class.cch-tile-busy]="busy.has(m.id)">
          <div class="cch-tile-head">
            <a class="cch-name" [routerLink]="['/crm/leads/campaigns', m.campaignId]" [title]="'Open ' + (m.campaignName || 'campaign')">{{ m.campaignName || 'Campaign' }}</a>
            <span *ngIf="campaignStatus(m) as status" class="cch-chip" [ngClass]="'cch-chip-' + chipTone(status)">{{ status }}</span>
            <button *ngIf="!readOnly" type="button" class="cch-icon-btn" title="Remove from campaign"
              [attr.aria-label]="'Remove from ' + (m.campaignName || 'campaign')" [disabled]="busy.has(m.id)"
              (click)="confirming = confirming === m.id ? null : m.id">
              <i class="pi pi-times"></i>
            </button>
          </div>

          <div *ngIf="confirming === m.id" class="cch-confirm" role="alert">
            <span>Remove from this campaign?</span>
            <button type="button" class="cch-btn cch-btn-sm cch-btn-danger" (click)="remove(m)">Remove</button>
            <button type="button" class="cch-btn cch-btn-sm" (click)="confirming = null">Cancel</button>
          </div>

          <!-- Stacked fields, as on an SLDS record: each label above its value, so nothing wraps beside a control. -->
          <div class="cch-fields">
            <div class="cch-field cch-field-wide">
              <div class="cch-label-row">
                <label class="cch-label" [attr.for]="'cch-status-' + m.id">Member Status</label>
                <!-- Beside the label, so the row never moves while the server takes a change. -->
                <span class="cch-feedback" aria-live="polite">
                  <ng-container *ngIf="busy.has(m.id)"><i class="pi pi-spin pi-spinner" aria-hidden="true"></i> Saving</ng-container>
                  <span *ngIf="!busy.has(m.id) && saved.has(m.id)" class="cch-saved"><i class="pi pi-check" aria-hidden="true"></i> Saved</span>
                </span>
              </div>
              <div class="cch-status-row">
                <p-dropdown *ngIf="!readOnly; else statusText" [options]="statusesFor(m)" [ngModel]="shownStatus(m)"
                  (ngModelChange)="changeStatus(m, $event)" [disabled]="busy.has(m.id)" appendTo="body"
                  [inputId]="'cch-status-' + m.id" panelStyleClass="cch-status-panel" styleClass="cch-status"></p-dropdown>
                <ng-template #statusText><span class="cch-value">{{ m.status }}</span></ng-template>
                <span *ngIf="responded(m)" class="cch-responded" pTooltip="This status counts as a response to the campaign" tooltipPosition="top">
                  <i class="pi pi-check-circle" aria-hidden="true"></i> Responded
                </span>
              </div>
            </div>
            <div class="cch-field">
              <span class="cch-label">Member Since</span>
              <span class="cch-value">{{ m.addedDate | crmDate:'mediumDate' }}</span>
            </div>
            <div class="cch-field">
              <span class="cch-label">Type</span>
              <span class="cch-value">{{ campaignType(m) || '—' }}</span>
            </div>
          </div>
        </li>
      </ul>

      <div *ngIf="!loading && !error && !members.length" class="cch-empty">
        <i class="pi pi-megaphone" aria-hidden="true"></i>
        <span>Not a member of any campaign yet.</span>
      </div>
      <footer *ngIf="!loading && !error && members.length > limit" class="cch-foot">
        <button type="button" class="cch-link" (click)="showAll = !showAll">
          {{ showAll ? 'Show less' : 'View All (' + members.length + ')' }}
        </button>
      </footer>
    </section>

    <crm-add-to-campaign-dialog [kind]="kind" [records]="targets" [(visible)]="adding" (added)="load()"></crm-add-to-campaign-dialog>
  `,
  styles: [`
    :host { display: block; }
    .cch { display: flex; flex-direction: column; min-width: 0; }

    /* Header: icon, title with count, the action on the right. */
    .cch-head { display: flex; align-items: center; gap: 10px; padding-bottom: 12px; margin-bottom: 12px;
      border-bottom: 1px solid var(--brand-border); }
    .cch-head-icon { width: 28px; height: 28px; border-radius: 4px; background: #f88962; color: #fff; flex-shrink: 0;
      display: inline-flex; align-items: center; justify-content: center; }
    .cch-head-icon .pi { font-size: 14px; }
    .cch-title { flex: 1; min-width: 0; margin: 0; font-size: 14px; font-weight: 700; color: var(--brand-text); line-height: 20px; }
    .cch-count { font-weight: 400; color: var(--brand-text-secondary); }

    /* SLDS neutral button. */
    .cch-btn { flex-shrink: 0; height: 32px; padding: 0 12px; font-size: 13px; font-weight: 600; line-height: 30px;
      color: var(--brand-primary); background: #fff; border: 1px solid var(--brand-border-strong); border-radius: 4px; cursor: pointer; white-space: nowrap;
      transition: background-color .12s, border-color .12s; }
    .cch-btn:hover { background: var(--brand-surface-subtle); border-color: var(--brand-text-disabled); }
    .cch-btn:focus-visible { outline: none; box-shadow: 0 0 3px var(--brand-primary); border-color: var(--brand-primary); }
    .cch-btn-sm { height: 26px; line-height: 24px; padding: 0 10px; font-size: 12px; }
    .cch-btn-danger { color: #fff; background: var(--brand-danger); border-color: var(--brand-danger); }
    .cch-btn-danger:hover { background: var(--brand-danger); border-color: var(--brand-danger); }

    .cch-icon-btn { flex-shrink: 0; width: 26px; height: 26px; display: inline-flex; align-items: center; justify-content: center;
      color: var(--brand-text-secondary); background: none; border: 1px solid transparent; border-radius: 4px; cursor: pointer;
      transition: color .12s, background-color .12s, border-color .12s; }
    .cch-icon-btn .pi { font-size: 11px; }
    .cch-icon-btn:hover:not([disabled]) { color: var(--brand-danger); background: var(--brand-danger-tint); border-color: var(--brand-danger-tint); }
    .cch-icon-btn:focus-visible { outline: 2px solid var(--brand-primary); outline-offset: 1px; }
    .cch-icon-btn[disabled] { color: var(--brand-border-strong); cursor: default; }

    /* A tile per campaign. */
    .cch-list { list-style: none; margin: 0; padding: 0; display: flex; flex-direction: column; gap: 10px; }
    .cch-tile { padding: 12px 14px; background: #fff; border: 1px solid var(--brand-border); border-radius: 4px;
      transition: border-color .12s, box-shadow .12s, opacity .12s; }
    .cch-tile:hover { border-color: var(--brand-border-strong); box-shadow: 0 2px 2px rgba(0, 0, 0, .05); }
    .cch-tile-busy { opacity: .8; }
    .cch-tile-head { display: flex; align-items: center; gap: 8px; min-width: 0; }
    .cch-name { flex: 1; min-width: 0; font-size: 14px; font-weight: 700; line-height: 20px; color: var(--brand-primary); text-decoration: none;
      white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
    .cch-name:hover { color: var(--brand-primary-hover); text-decoration: underline; }
    .cch-name:focus-visible { outline: 2px solid var(--brand-primary); outline-offset: 1px; border-radius: 2px; }
    .cch-chip { flex-shrink: 0; font-size: 11px; font-weight: 600; line-height: 18px; padding: 0 8px; border-radius: 15px;
      white-space: nowrap; border: 1px solid transparent; }
    .cch-chip-open { color: var(--brand-primary-hover); background: var(--brand-primary-tint); border-color: #c9d9ee; }
    .cch-chip-done { color: var(--brand-success); background: #ebf7ee; border-color: #c2e8cb; }
    .cch-chip-closed { color: var(--brand-text); background: var(--brand-surface-subtle); border-color: var(--brand-border); }

    .cch-confirm { display: flex; align-items: center; gap: 8px; margin-top: 10px; padding: 8px 10px; font-size: 12px;
      color: var(--brand-text); background: var(--brand-danger-tint); border: 1px solid var(--brand-danger-tint); border-radius: 4px; }
    .cch-confirm span { flex: 1; min-width: 0; }

    /* Stacked fields in two columns; the status takes the whole row. */
    .cch-fields { display: grid; grid-template-columns: repeat(2, minmax(0, 1fr)); gap: 10px 16px; margin-top: 10px;
      padding-top: 10px; border-top: 1px solid var(--brand-surface-subtle); }
    .cch-field { display: flex; flex-direction: column; gap: 2px; min-width: 0; }
    .cch-field-wide { grid-column: 1 / -1; }
    .cch-label-row { display: flex; align-items: center; justify-content: space-between; gap: 8px; min-height: 18px; }
    .cch-label { margin: 0; font-size: 12px; font-weight: 400; line-height: 18px; color: var(--brand-text-secondary); white-space: nowrap; }
    .cch-value { font-size: 13px; line-height: 20px; color: var(--brand-text); white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
    .cch-status-row { display: flex; align-items: center; gap: 10px; min-width: 0; }
    .cch-feedback { display: inline-flex; align-items: center; gap: 4px; font-size: 11px; color: var(--brand-primary); white-space: nowrap; }
    .cch-feedback .pi { font-size: 11px; }
    .cch-saved { display: inline-flex; align-items: center; gap: 3px; font-weight: 600; color: var(--brand-success); animation: cch-fade 2s ease forwards; }
    @keyframes cch-fade { 0%, 70% { opacity: 1; } 100% { opacity: 0; } }
    .cch-responded { display: inline-flex; align-items: center; gap: 4px; flex-shrink: 0; font-size: 12px; font-weight: 600;
      color: var(--brand-success); white-space: nowrap; }
    .cch-responded .pi { font-size: 12px; }

    /* The status picker as an SLDS combobox: one line, 32px, the label never wraps. */
    :host ::ng-deep .cch-status { flex: 1 1 auto; width: 100%; min-width: 0; max-width: 240px; height: 32px; align-items: center;
      background: #fff; border: 1px solid var(--brand-border-strong); border-radius: 4px; box-shadow: none; transition: border-color .12s, box-shadow .12s; }
    :host ::ng-deep .cch-status:not(.p-disabled):hover { border-color: var(--brand-text-disabled); }
    :host ::ng-deep .cch-status.p-focus { border-color: var(--brand-primary); box-shadow: 0 0 3px var(--brand-primary); }
    :host ::ng-deep .cch-status .p-dropdown-label { padding: 0 10px; font-size: 13px; line-height: 30px; color: var(--brand-text);
      white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
    :host ::ng-deep .cch-status .p-dropdown-trigger { width: 30px; color: var(--brand-text-secondary); }
    :host ::ng-deep .cch-status .p-dropdown-trigger-icon { font-size: 11px; }
    ::ng-deep .cch-status-panel { border: 1px solid var(--brand-border); border-radius: 4px; box-shadow: 0 2px 3px rgba(0, 0, 0, .16); }
    ::ng-deep .cch-status-panel .p-dropdown-items { padding: 4px 0; }
    ::ng-deep .cch-status-panel .p-dropdown-item { padding: 8px 12px; font-size: 13px; line-height: 18px; white-space: nowrap; }
    ::ng-deep .cch-status-panel .p-dropdown-item.p-highlight { color: var(--brand-primary); background: var(--brand-surface-subtle); font-weight: 600; }

    .cch-empty { display: flex; flex-direction: column; align-items: center; gap: 6px; padding: 16px 0 6px; color: var(--brand-text-secondary); font-size: 13px; }
    .cch-empty > .pi { font-size: 20px; color: var(--brand-border-strong); }
    .cch-error { color: var(--brand-danger); text-align: center; }
    .cch-foot { display: flex; justify-content: center; margin-top: 12px; padding-top: 10px; border-top: 1px solid var(--brand-border); }
    .cch-link { background: none; border: none; padding: 0; color: var(--brand-primary); cursor: pointer; font-size: 13px; }
    .cch-link:hover { text-decoration: underline; }

    @media (max-width: 400px) {
      .cch-fields { grid-template-columns: minmax(0, 1fr); }
      .cch-head { flex-wrap: wrap; }
    }
  `],
})
export class CrmCampaignHistoryComponent implements OnChanges, OnDestroy {
  @Input() kind: 'lead' | 'contact' = 'lead';
  @Input() recordId = '';
  @Input() recordName = '';
  /** A converted lead: its history shows, but nothing changes it. */
  @Input() readOnly = false;

  readonly limit = 5;
  members: CrmCampaignMember[] = [];
  showAll = false;
  adding = false;
  confirming: string | null = null;
  /** Memberships with a change on its way to the server. */
  busy = new Set<string>();
  /** Memberships whose status the server just took ("Saved" shows for a moment). */
  saved = new Set<string>();
  /** The status picked for a membership while the server takes it; what the server has otherwise. */
  private pending = new Map<string, string>();
  /** The campaigns of the memberships, read with them: each one's own status and type. */
  private campaigns = new Map<string, CampaignDto>();
  /** The memberships are being read from the server, or why they could not be. */
  loading = false;
  error = '';
  private sub?: Subscription;
  private timers: ReturnType<typeof setTimeout>[] = [];

  constructor(private campaignApi: CampaignApiService, @Optional() private messages: MessageService | null) {}

  get shown(): CrmCampaignMember[] { return this.showAll ? this.members : this.members.slice(0, this.limit); }
  get targets(): CampaignTargetRecord[] {
    return [{ id: this.recordId, name: this.recordName || (this.kind === 'lead' ? 'This lead' : 'This contact'), readOnly: this.readOnly }];
  }

  ngOnChanges(changes: SimpleChanges): void {
    if (changes['recordId'] || changes['kind']) { this.load(); }
  }

  /** Reads the record's memberships from the server, with their campaigns (status and type). */
  load(): void {
    this.sub?.unsubscribe();
    this.members = [];
    this.campaigns.clear();
    this.error = '';
    if (!this.recordId) { this.loading = false; return; }
    const id = this.recordId;
    this.loading = true;
    this.sub = this.campaignApi.members(this.kind === 'lead' ? { leadIds: [id] } : { contactIds: [id] }).pipe(
      switchMap(members => this.campaignApi.campaignsByIds(members.map(m => m.campaignId)).pipe(map(campaigns => ({ members, campaigns })))),
    ).subscribe({
      next: ({ members, campaigns }) => {
        if (this.recordId !== id) { return; }
        this.loading = false;
        this.campaigns = new Map(campaigns.map(c => [c.id, c]));
        this.members = members
          .filter(m => m.contactId === id)
          .sort((a, b) => new Date(b.addedDate).getTime() - new Date(a.addedDate).getTime());
      },
      error: err => {
        if (this.recordId !== id) { return; }
        this.loading = false;
        this.error = campaignFailureText(err, 'The server did not answer.');
      },
    });
  }

  ngOnDestroy(): void {
    this.sub?.unsubscribe();
    this.timers.forEach(t => clearTimeout(t));
  }

  trackById(_: number, m: CrmCampaignMember): string { return m.id; }

  private campaignOf(m: CrmCampaignMember): CampaignDto | undefined {
    return this.campaigns.get(m.campaignId);
  }

  /** The member's campaign's own status (Planned, In Progress, Completed, Aborted). */
  campaignStatus(m: CrmCampaignMember): string { return this.campaignOf(m)?.status || ''; }
  campaignType(m: CrmCampaignMember): string { return this.campaignOf(m)?.type || ''; }

  /** The chip's colour for a campaign status: under way, finished, or called off / not started. */
  chipTone(status: string): 'open' | 'done' | 'closed' {
    const s = status.toLowerCase();
    if (s === 'completed') { return 'done'; }
    if (s === 'aborted' || s === 'planned') { return 'closed'; }
    return 'open';
  }

  /** Whether the member's status counts as a response to its campaign. */
  responded(m: CrmCampaignMember): boolean {
    return hasResponded(this.campaignType(m), this.shownStatus(m));
  }

  /** The statuses of the member's campaign type, plus the member's own if it is another. */
  statusesFor(m: CrmCampaignMember): string[] {
    return memberStatusesFor(this.campaignType(m), m.status);
  }

  /** What the status dropdown shows: the one on its way to the server, else the server's. */
  shownStatus(m: CrmCampaignMember): string { return this.pending.get(m.id) ?? m.status; }

  openAdd(): void { this.adding = true; }

  changeStatus(m: CrmCampaignMember, status: string): void {
    if (!status || status === m.status || this.busy.has(m.id)) { return; }
    this.pending.set(m.id, status);
    this.busy.add(m.id);
    this.saved.delete(m.id);
    this.campaignApi.updateMemberStatus(m.id, status).subscribe({
      next: saved => {
        // The server's answer is what the row shows now.
        this.members = this.members.map(x => x.id === m.id ? { ...x, status: saved.status || status } : x);
        this.pending.delete(m.id);
        this.busy.delete(m.id);
        this.flashSaved(m.id);
        this.notify({ severity: 'success', summary: 'Member status updated', detail: `${m.campaignName}: ${status}.` });
      },
      error: err => {
        // Back to what the server has.
        this.pending.delete(m.id);
        this.busy.delete(m.id);
        this.notify({ severity: 'error', summary: 'Status not changed', detail: campaignFailureText(err, 'The server did not take the change.') });
      },
    });
  }

  remove(m: CrmCampaignMember): void {
    this.confirming = null;
    this.busy.add(m.id);
    this.campaignApi.deleteMember(m.id).subscribe({
      next: () => {
        this.busy.delete(m.id);
        this.notify({ severity: 'success', summary: 'Removed from campaign', detail: m.campaignName });
        this.load();
      },
      error: err => {
        this.busy.delete(m.id);
        this.notify({ severity: 'error', summary: 'Not removed', detail: campaignFailureText(err, 'The server did not remove it.') });
      },
    });
  }

  private flashSaved(id: string): void {
    this.saved.add(id);
    this.timers.push(setTimeout(() => this.saved.delete(id), SAVED_FLASH_MS));
  }

  private notify(message: { severity: string; summary: string; detail: string }): void {
    this.messages?.add({ ...message, life: message.severity === 'error' ? 7000 : 3500 });
  }
}
