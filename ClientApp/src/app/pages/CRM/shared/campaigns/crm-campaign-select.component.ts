import { Component, EventEmitter, Input, OnDestroy, OnInit, Output } from '@angular/core';
import { CommonModule } from '@angular/common';
import { FormsModule } from '@angular/forms';
import { Subscription } from 'rxjs';
import { DropdownModule } from 'primeng/dropdown';

import { CampaignApiService, campaignFailureText } from '../../campaigns/campaign.service';
import { campaignAcceptsMembers } from './campaign-member-status';
import { CrmNewCampaignDialogComponent } from './crm-new-campaign-dialog.component';

/** A campaign as the picker lists it. */
export interface CampaignOption {
  id: string;
  name: string;
  status?: string;
  type?: string;
  /** Aborted or completed; not selectable where `closedDisabled` is set. */
  closed: boolean;
}

/**
 * The one campaign picker of the CRM: Add to Campaign, and Primary Campaign Source on leads and
 * opportunities. A searchable list of every campaign, its status beside each, and "+ New
 * Campaign" at the foot of the list, which creates one without leaving the page and picks it.
 *
 * The list opens on the page's body layer (appendTo body), so it floats over the fields below it
 * and over a dialog's edge instead of pushing or being cut by them. The campaigns are read from the
 * server when the picker shows (a loader in the list while it waits; the server's reason with Try
 * again under it when it cannot).
 *
 *   <crm-campaign-select [(value)]="campaignId" (campaignChange)="onPick($event)" [closedDisabled]="true">
 */
@Component({
  selector: 'crm-campaign-select',
  standalone: true,
  imports: [CommonModule, FormsModule, DropdownModule, CrmNewCampaignDialogComponent],
  template: `
    <p-dropdown [inputId]="inputId" [options]="options" [ngModel]="value" (ngModelChange)="pick($event)"
      optionLabel="name" optionValue="id" [optionDisabled]="closedDisabled ? 'closed' : ''"
      [filter]="true" filterBy="name" (onFilter)="typed = $event?.filter || ''" [resetFilterOnHide]="true"
      [showClear]="showClear" [placeholder]="loading ? 'Loading campaigns…' : placeholder" [disabled]="disabled"
      appendTo="body" scrollHeight="240px" styleClass="w-100 ccs" panelStyleClass="ccs-panel"
      [emptyMessage]="loading ? 'Loading campaigns…' : error ? 'The campaigns could not be read.' : 'No campaigns yet'" emptyFilterMessage="No matching campaigns">
      <ng-template let-c pTemplate="item">
        <div class="ccs-item" [class.ccs-closed]="closedDisabled && c.closed">
          <span class="ccs-name">{{ c.name }}</span>
          <span *ngIf="memberOf?.has(c.id)" class="ccs-member">Member</span>
          <small *ngIf="c.status" class="ccs-status">{{ c.status }}<ng-container *ngIf="closedDisabled && c.closed"> · no new members</ng-container></small>
        </div>
      </ng-template>
      <!-- the standard quick action, always at the foot of the list. -->
      <ng-template pTemplate="footer">
        <button *ngIf="allowCreate" type="button" class="ccs-new" (click)="openCreate()">
          <i class="pi pi-plus" aria-hidden="true"></i>
          <span>New Campaign<ng-container *ngIf="typed.trim()">: "{{ typed.trim() }}"</ng-container></span>
        </button>
      </ng-template>
    </p-dropdown>
    <div *ngIf="error && !loading" class="ccs-error" role="alert" data-test="campaigns-error">
      The campaigns could not be read from the server: {{ error }}
      <a href="javascript:void(0)" (click)="load()">Try again</a>
    </div>

    <crm-new-campaign-dialog *ngIf="allowCreate" [(visible)]="creating" [initialName]="createName"
      (created)="onCreated($event)"></crm-new-campaign-dialog>
  `,
  styles: [`
    :host { display: block; min-width: 0; }
    .ccs-item { display: flex; justify-content: space-between; align-items: baseline; gap: 12px; width: 100%; min-width: 0; }
    .ccs-name { min-width: 0; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
    .ccs-status { flex-shrink: 0; color: var(--brand-text-secondary); font-size: 11px; }
    .ccs-member { flex-shrink: 0; font-size: 11px; font-weight: 600; line-height: 16px; padding: 0 6px; border-radius: 10px;
      color: var(--brand-primary-hover); background: #e5f1fb; }
    .ccs-closed { opacity: .6; }
    .ccs-error { margin-top: 4px; font-size: 12px; color: var(--brand-danger); }
    /* The panel lives on <body>: kept to the field's width, over everything below it. */
    ::ng-deep .ccs-panel.p-dropdown-panel { max-width: min(480px, calc(100vw - 32px)); box-shadow: 0 4px 14px rgba(0, 0, 0, .16); }
    ::ng-deep .ccs-panel .p-dropdown-items .p-dropdown-item { padding: 8px 12px; font-size: 13px; }
    ::ng-deep .ccs-panel .p-dropdown-footer { border-top: 1px solid var(--brand-border); padding: 0; }
    ::ng-deep .ccs-panel .ccs-new { display: flex; align-items: center; gap: 8px; width: 100%; padding: 10px 12px; border: 0;
      background: #fff; color: var(--brand-primary); font-size: 13px; font-weight: 600; text-align: left; cursor: pointer; }
    ::ng-deep .ccs-panel .ccs-new:hover, ::ng-deep .ccs-panel .ccs-new:focus-visible { background: #f3f8fe; outline: none; }
    ::ng-deep .ccs-panel .ccs-new span { min-width: 0; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
  `],
})
export class CrmCampaignSelectComponent implements OnInit, OnDestroy {
  /** The campaign picked (its id). */
  @Input() value: string | null | undefined = null;
  @Output() valueChange = new EventEmitter<string | null>();
  /** The campaign picked, or null when cleared. */
  @Output() campaignChange = new EventEmitter<CampaignOption | null>();

  @Input() inputId = '';
  @Input() placeholder = 'Search campaigns...';
  @Input() showClear = true;
  @Input() disabled = false;
  /** Aborted and completed campaigns listed last and not selectable (they take no new members). */
  @Input() closedDisabled = false;
  /** Campaigns the record being added is in already, tagged "Member" (Add to Campaign). */
  @Input() memberOf: ReadonlySet<string> | null = null;
  /** Offer "+ New Campaign" at the foot of the list. */
  @Input() allowCreate = true;

  options: CampaignOption[] = [];
  /** What is typed in the search box, to name a new campaign with. */
  typed = '';
  createName = '';
  creating = false;
  /** The campaigns are being read from the server, or why they could not be. */
  loading = false;
  error = '';
  /** Every campaign as the server listed it, for the page (Add to Campaign reads its picked campaign from here). */
  @Output() campaignsLoaded = new EventEmitter<CampaignOption[]>();
  private sub?: Subscription;

  constructor(private campaignApi: CampaignApiService) {}

  ngOnInit(): void {
    this.load();
  }

  /** Reads every campaign from the server. */
  load(): void {
    this.sub?.unsubscribe();
    this.loading = true;
    this.error = '';
    this.sub = this.campaignApi.listCampaigns().subscribe({
      next: list => {
        this.loading = false;
        this.options = list.map((c: any): CampaignOption => ({
          id: c.id, name: c.name || 'Untitled campaign', status: c.status, type: c.type, closed: !campaignAcceptsMembers(c.status),
        })).sort((a, b) => (this.closedDisabled ? Number(a.closed) - Number(b.closed) : 0) || a.name.localeCompare(b.name));
        this.campaignsLoaded.emit(this.options);
      },
      error: err => {
        this.loading = false;
        this.options = [];
        this.error = campaignFailureText(err, 'The server did not answer.');
      },
    });
  }

  ngOnDestroy(): void { this.sub?.unsubscribe(); }

  pick(id: string | null): void {
    this.value = id ?? null;
    this.valueChange.emit(this.value);
    this.campaignChange.emit(this.options.find(o => o.id === this.value) ?? null);
  }

  openCreate(): void {
    this.createName = this.typed;
    this.creating = true;
  }

  /** The new campaign, as the server created it, is listed and picked, so the page takes it like any other pick. */
  onCreated(campaign: any): void {
    if (!this.options.some(o => o.id === campaign.id)) {
      this.options = [{ id: campaign.id, name: campaign.name, status: campaign.status, type: campaign.type, closed: !campaignAcceptsMembers(campaign.status) }, ...this.options];
      this.campaignsLoaded.emit(this.options);
    }
    this.pick(campaign.id);
  }
}
