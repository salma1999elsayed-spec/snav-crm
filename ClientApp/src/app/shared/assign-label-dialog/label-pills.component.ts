import { Component, Input } from '@angular/core';
import { CommonModule } from '@angular/common';
import { CrmLabel } from './label-api.service';

/**
 * The labels a record carries, as badge pills: the one look for the Labels column of every list
 * and the header of every record page. Kept out of the data columns (Name, Amount, Phone...).
 * While a list reads its rows' labels from the server the cell shows a small loader instead.
 */
@Component({
  selector: 'crm-label-pills',
  standalone: true,
  imports: [CommonModule],
  template: `
    <i *ngIf="loading; else read" class="pi pi-spin pi-spinner crm-label-loading" role="status" aria-label="Loading labels"></i>
    <ng-template #read>
      <span class="crm-label-pills" *ngIf="labels?.length; else none">
        <span *ngFor="let l of labels; trackBy: trackById" class="crm-label-pill" [title]="l.name"
          [style.background]="l.color + '22'" [style.color]="l.color" [style.borderColor]="l.color + '55'">
          <i class="pi pi-tag" aria-hidden="true"></i>{{ l.name }}
        </span>
      </span>
    </ng-template>
    <ng-template #none><span *ngIf="dashWhenEmpty" class="crm-label-none">—</span></ng-template>
  `,
  styles: [`
    :host { display: inline-block; max-width: 100%; }
    .crm-label-pills { display: inline-flex; flex-wrap: wrap; gap: 4px; }
    .crm-label-pill {
      display: inline-flex; align-items: center; gap: 4px; max-width: 160px;
      padding: 1px 8px; border: 1px solid transparent; border-radius: 999px;
      font-size: 11px; font-weight: 600; line-height: 18px; white-space: nowrap;
      overflow: hidden; text-overflow: ellipsis;
    }
    .crm-label-pill .pi { font-size: 9px; }
    .crm-label-none { color: var(--brand-text-disabled); }
    .crm-label-loading { font-size: 11px; color: var(--brand-text-disabled); }
  `],
})
export class CrmLabelPillsComponent {
  @Input() labels: CrmLabel[] | null | undefined = [];
  /** A list cell shows "—" for a record with no label; a page header shows nothing. */
  @Input() dashWhenEmpty = true;
  /** The labels are being read from the server. */
  @Input() loading = false;

  trackById(_i: number, l: CrmLabel): string { return l.id; }
}
