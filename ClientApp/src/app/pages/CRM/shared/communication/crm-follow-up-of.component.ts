import { ChangeDetectionStrategy, Component, EventEmitter, Input, OnChanges, Output } from '@angular/core';
import { CommonModule } from '@angular/common';
import { FormsModule } from '@angular/forms';
import { DropdownModule } from 'primeng/dropdown';

import { FollowUpOption, ThreadableActivity, followUpOptions } from './activity-thread.util';

/**
 * "Follow-up of": which earlier activity of the record a new call, task, meeting or email
 * continues, so the record's history shows it in that activity's thread. The page fills it with
 * the latest activity (defaultFollowUpParent) or the one a follow-up was started from; None
 * starts a new interaction.
 *
 *   <crm-follow-up-of [activities]="activities" [(parentId)]="followUpParentId"></crm-follow-up-of>
 */
@Component({
  selector: 'crm-follow-up-of',
  standalone: true,
  imports: [CommonModule, FormsModule, DropdownModule],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <div class="cfu">
      <label *ngIf="showLabel" class="cfu-label" [attr.for]="inputId">Follow-up of</label>
      <p-dropdown [inputId]="inputId" [options]="options" [ngModel]="parentId" (ngModelChange)="pick($event)"
        optionLabel="label" optionValue="value" [filter]="options.length > 8" filterBy="label,detail"
        appendTo="body" scrollHeight="260px" styleClass="w-100 cfu-dropdown" placeholder="None (new interaction)">
        <ng-template let-option pTemplate="item">
          <div class="cfu-item">
            <i [class]="option.icon"></i>
            <div class="cfu-text">
              <span class="cfu-title">{{ option.label }}</span>
              <span class="cfu-detail" *ngIf="option.detail">{{ option.detail }}</span>
            </div>
          </div>
        </ng-template>
        <ng-template let-option pTemplate="selectedItem">
          <div class="cfu-item" *ngIf="option">
            <i [class]="option.icon"></i><span class="cfu-title">{{ option.label }}</span>
          </div>
        </ng-template>
      </p-dropdown>
      <small class="cfu-hint">{{ parentId ? 'Shown in the same thread in Past Activity.' : 'Starts a new thread.' }}</small>
    </div>
  `,
  styles: [`
    .cfu { display: flex; flex-direction: column; gap: 4px; }
    .cfu-label { font-size: 12px; font-weight: 600; color: var(--brand-text); margin: 0; }
    .cfu-item { display: flex; align-items: center; gap: 8px; min-width: 0; }
    .cfu-item .pi { font-size: 12px; color: var(--brand-text-secondary); }
    .cfu-text { display: flex; flex-direction: column; min-width: 0; }
    .cfu-title { font-size: 13px; color: var(--brand-text); white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
    .cfu-detail { font-size: 11px; color: var(--brand-text-secondary); }
    .cfu-hint { font-size: 11px; color: var(--brand-text-secondary); }
  `],
})
export class CrmFollowUpOfComponent implements OnChanges {
  private static nextId = 0;
  readonly inputId = `cfu-${CrmFollowUpOfComponent.nextId++}`;

  /** The record's activities to choose from. */
  @Input() activities: readonly ThreadableActivity[] = [];
  /** Leaves this one out (the activity being edited). */
  @Input() excludeId: string | null = null;
  @Input() parentId: string | null = null;
  /** Off where the form labels its rows itself (the email composer). */
  @Input() showLabel = true;
  @Output() parentIdChange = new EventEmitter<string | null>();

  options: FollowUpOption[] = followUpOptions([]);

  ngOnChanges(): void {
    this.options = followUpOptions(this.activities.filter(a => a.id !== this.excludeId));
  }

  pick(value: string | null): void {
    this.parentId = value ?? null;
    this.parentIdChange.emit(this.parentId);
  }
}
