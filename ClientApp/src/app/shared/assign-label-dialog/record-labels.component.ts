import { Component, Input, OnChanges, OnDestroy, inject } from '@angular/core';
import { CommonModule } from '@angular/common';
import { Subscription } from 'rxjs';
import { finalize } from 'rxjs/operators';
import { MessageService } from 'primeng/api';
import { AssignLabelDialogComponent, LabelsSaved, labelsSavedToast } from './assign-label-dialog.component';
import { CrmLabel, LabelApiService, LabelRecordType, labelErrorText } from './label-api.service';
import { CrmLabelPillsComponent } from './label-pills.component';

/**
 * A record page's labels: its pills under the record name, and the button that opens Assign Label
 * for this one record, where they show checked and can be taken off. The same on every page.
 * They are read from the server when the page opens (a loader meanwhile, the server's reason with
 * Try again when the read fails) and again after Assign Label saved.
 */
@Component({
  selector: 'crm-record-labels',
  standalone: true,
  imports: [CommonModule, AssignLabelDialogComponent, CrmLabelPillsComponent],
  template: `
    <span class="crm-record-labels" *ngIf="recordId">
      <span *ngIf="error && !loading" class="crm-record-labels-error" role="alert">
        Labels not loaded: {{ error }}
        <button type="button" class="crm-record-labels-retry" (click)="load()">Try again</button>
      </span>
      <ng-container *ngIf="!error || loading">
        <crm-label-pills [labels]="labels" [loading]="loading" [dashWhenEmpty]="dashWhenEmpty"></crm-label-pills>
        <button *ngIf="!readOnly && !loading" type="button" class="crm-record-labels-edit" (click)="open = true"
          [attr.aria-label]="labels.length ? 'Edit labels' : 'Assign label'">
          <i class="pi pi-tag"></i>{{ labels.length ? 'Edit Labels' : 'Assign Label' }}
        </button>
      </ng-container>
    </span>
    <app-assign-label-dialog *ngIf="!readOnly" [(visible)]="open" [recordType]="recordType" [selectedIds]="ids"
      (labelsSaved)="onSaved($event)"></app-assign-label-dialog>
  `,
  styles: [`
    .crm-record-labels { display: inline-flex; flex-wrap: wrap; align-items: center; gap: 6px; }
    .crm-record-labels-edit, .crm-record-labels-retry {
      display: inline-flex; align-items: center; gap: 4px; padding: 1px 8px; border: 1px dashed var(--brand-text-disabled);
      border-radius: 999px; background: transparent; color: var(--brand-text-secondary); font-size: 11px; line-height: 18px; cursor: pointer;
    }
    .crm-record-labels-edit:hover, .crm-record-labels-retry:hover { background: var(--brand-surface-subtle); }
    .crm-record-labels-edit .pi { font-size: 9px; }
    .crm-record-labels-error { display: inline-flex; align-items: center; gap: 6px; color: var(--brand-danger); font-size: 11px; }
  `],
})
export class CrmRecordLabelsComponent implements OnChanges, OnDestroy {
  @Input({ required: true }) recordType!: LabelRecordType;
  @Input() recordId: string | null | undefined;
  /** A record that may not be changed (a converted lead): its labels show, without the button. */
  @Input() readOnly = false;
  /** In a list cell: "—" for a record with no label (a page header shows nothing). */
  @Input() dashWhenEmpty = false;

  labels: CrmLabel[] = [];
  ids: string[] = [];
  open = false;
  loading = false;
  /** Why the labels were not read, in the server's words. */
  error = '';

  private readonly api = inject(LabelApiService);
  private readonly messages = inject(MessageService, { optional: true });
  private request?: Subscription;
  private loadedFor = '';

  ngOnChanges(): void {
    this.ids = this.recordId ? [this.recordId] : [];
    const key = `${this.recordType}|${this.recordId ?? ''}`;
    if (key !== this.loadedFor) { this.load(); }
  }

  ngOnDestroy(): void {
    this.request?.unsubscribe();
  }

  onSaved(event: LabelsSaved): void {
    this.messages?.add(labelsSavedToast(event));
    this.load();
  }

  /** Reads this record's labels from the server. */
  load(): void {
    this.request?.unsubscribe();
    this.loadedFor = `${this.recordType}|${this.recordId ?? ''}`;
    this.labels = [];
    this.error = '';
    const id = this.recordId;
    if (!id) { this.loading = false; return; }
    this.loading = true;
    this.request = this.api.labelsOf(this.recordType, [id]).pipe(finalize(() => { this.loading = false; })).subscribe({
      next: byRecord => { this.labels = byRecord[id] ?? []; },
      error: err => { this.error = labelErrorText(err); },
    });
  }
}
