import { Component, EventEmitter, Input, OnChanges, Output, SimpleChanges } from '@angular/core';
import { CommonModule } from '@angular/common';
import { FormsModule } from '@angular/forms';
import { ButtonModule } from 'primeng/button';
import { CalendarModule } from 'primeng/calendar';
import { DialogModule } from 'primeng/dialog';
import { DropdownModule } from 'primeng/dropdown';
import { InputTextModule } from 'primeng/inputtext';

import { CampaignApiService, campaignFailureText } from '../../campaigns/campaign.service';
import { CAMPAIGN_TYPE_OPTIONS } from './campaign-member-status';

/** The statuses a new campaign can start in: one that ended or was called off takes no members. */
const NEW_CAMPAIGN_STATUSES = [
  { label: 'Planned', value: 'Planned' },
  { label: 'In Progress', value: 'In Progress' },
];

/** The server's limit on a campaign's name (CreateCampaignValidator). */
export const CAMPAIGN_NAME_MAX = 150;

/**
 * "+ New Campaign" without leaving the page (quick action): the few fields a campaign
 * needs to be picked at once (Name, Type, Status, Start and End). Created on the server; the page
 * gets the campaign back (`created`) and picks it. A refusal, or a gateway without the route,
 * keeps the dialog open with the reason.
 *
 *   <crm-new-campaign-dialog [(visible)]="creating" [initialName]="typed" (created)="pick($event)">
 */
@Component({
  selector: 'crm-new-campaign-dialog',
  standalone: true,
  imports: [CommonModule, FormsModule, ButtonModule, CalendarModule, DialogModule, DropdownModule, InputTextModule],
  template: `
    <p-dialog [visible]="visible" (visibleChange)="close($event)" [modal]="true" [draggable]="false" [resizable]="false"
      header="New Campaign" [style]="{ width: '480px' }" [breakpoints]="{ '640px': '95vw' }" appendTo="body"
      styleClass="cnc-dialog">
      <form class="cnc" (ngSubmit)="save()" novalidate>
        <div class="cnc-field">
          <label class="cnc-label" for="cnc-name">Campaign Name <span class="text-danger">*</span></label>
          <input pInputText id="cnc-name" name="name" class="w-100" [(ngModel)]="name" [maxlength]="nameMax"
            [class.ng-invalid]="tried && !name.trim()" [class.ng-dirty]="tried" autocomplete="off" placeholder="Enter campaign name">
          <small class="cnc-error" *ngIf="tried && !name.trim()">Campaign Name is required.</small>
        </div>

        <div class="cnc-row">
          <div class="cnc-field">
            <label class="cnc-label" for="cnc-type">Type</label>
            <p-dropdown inputId="cnc-type" name="type" [options]="types" [(ngModel)]="type" optionLabel="label" optionValue="value"
              appendTo="body" styleClass="w-100" placeholder="--None--"></p-dropdown>
          </div>
          <div class="cnc-field">
            <label class="cnc-label" for="cnc-status">Status</label>
            <p-dropdown inputId="cnc-status" name="status" [options]="statuses" [(ngModel)]="status" optionLabel="label" optionValue="value"
              appendTo="body" styleClass="w-100"></p-dropdown>
          </div>
        </div>

        <div class="cnc-row">
          <div class="cnc-field">
            <label class="cnc-label" for="cnc-start">Start Date</label>
            <p-calendar inputId="cnc-start" name="start" [(ngModel)]="startDate" appendTo="body" [showIcon]="true"
              dateFormat="dd/mm/yy" styleClass="w-100"></p-calendar>
          </div>
          <div class="cnc-field">
            <label class="cnc-label" for="cnc-end">End Date</label>
            <p-calendar inputId="cnc-end" name="end" [(ngModel)]="endDate" appendTo="body" [showIcon]="true"
              dateFormat="dd/mm/yy" [minDate]="startDate || undefined" styleClass="w-100"></p-calendar>
            <small class="cnc-error" *ngIf="datesWrong">End Date must be on or after Start Date.</small>
          </div>
        </div>

        <div class="cnc-failure" *ngIf="failure" role="alert"><i class="pi pi-exclamation-triangle"></i> {{ failure }}</div>
      </form>

      <ng-template pTemplate="footer">
        <button pButton type="button" label="Cancel" class="p-button-text p-button-secondary" [disabled]="saving" (click)="close(false)"></button>
        <button pButton type="button" label="Save" icon="pi pi-check" [loading]="saving" [disabled]="saving" (click)="save()"></button>
      </ng-template>
    </p-dialog>
  `,
  styles: [`
    .cnc { display: flex; flex-direction: column; gap: 14px; }
    .cnc-row { display: grid; grid-template-columns: 1fr 1fr; gap: 12px; }
    @media (max-width: 480px) { .cnc-row { grid-template-columns: 1fr; } }
    .cnc-field { display: flex; flex-direction: column; gap: 4px; min-width: 0; }
    .cnc-label { font-size: 12px; font-weight: 600; color: var(--brand-text); margin: 0; }
    .cnc-error { color: var(--brand-danger); font-size: 12px; }
    .cnc-failure { display: flex; gap: 8px; align-items: flex-start; padding: 8px 10px; border-radius: 4px; font-size: 13px;
      color: var(--brand-danger); background: var(--brand-danger-tint); border: 1px solid var(--brand-danger-tint); }
    :host ::ng-deep .cnc-dialog .p-calendar { width: 100%; }
  `],
})
export class CrmNewCampaignDialogComponent implements OnChanges {
  @Input() visible = false;
  @Output() visibleChange = new EventEmitter<boolean>();
  /** What was typed in the campaign search, to start the name with. */
  @Input() initialName = '';
  /** The campaign the server created. */
  @Output() created = new EventEmitter<any>();

  readonly types = CAMPAIGN_TYPE_OPTIONS;
  readonly statuses = NEW_CAMPAIGN_STATUSES;
  readonly nameMax = CAMPAIGN_NAME_MAX;

  name = '';
  type = '';
  status = 'Planned';
  startDate: Date | null = null;
  endDate: Date | null = null;
  tried = false;
  saving = false;
  failure = '';

  constructor(private campaignApi: CampaignApiService) {}

  get datesWrong(): boolean {
    return !!this.startDate && !!this.endDate && this.endDate.getTime() < this.startDate.getTime();
  }

  ngOnChanges(changes: SimpleChanges): void {
    if (changes['visible'] && this.visible) {
      // Fresh each time it opens, named after what was being searched for.
      this.name = (this.initialName || '').trim().slice(0, CAMPAIGN_NAME_MAX);
      this.type = '';
      this.status = 'Planned';
      this.startDate = null;
      this.endDate = null;
      this.tried = false;
      this.failure = '';
    }
  }

  save(): void {
    this.tried = true;
    if (!this.name.trim() || this.datesWrong || this.saving) { return; }
    this.saving = true;
    this.failure = '';
    this.campaignApi.createCampaign({
      name: this.name.trim(), type: this.type || undefined, status: this.status, startDate: this.startDate, endDate: this.endDate,
    }).subscribe({
      next: campaign => {
        this.saving = false;
        this.created.emit(campaign);
        this.close(false);
      },
      error: err => {
        this.saving = false;
        this.failure = campaignFailureText(err, 'The server did not create the campaign.');
      },
    });
  }

  close(open: boolean): void {
    if (open || this.saving) { return; }
    this.visible = false;
    this.visibleChange.emit(false);
  }
}
