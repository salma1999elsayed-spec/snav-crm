import { Component, EventEmitter, Input, OnChanges, OnDestroy, Output, SimpleChanges } from '@angular/core';
import { CommonModule } from '@angular/common';
import { FormsModule } from '@angular/forms';
import { Subscription, forkJoin } from 'rxjs';
import { finalize } from 'rxjs/operators';
import { DialogModule } from 'primeng/dialog';
import { ButtonModule } from 'primeng/button';
import { CrmLabel, CrmLabelAssignment, LabelApiService, LabelRecordType, labelErrorText } from './label-api.service';

/** Whether a label is on every selected record, on some of them, or on none. */
export type LabelState = 'all' | 'some' | 'none';

/** What Save changed on the server: labels given to and taken from the selected records. */
export interface LabelsSaved {
  added: CrmLabel[];
  removed: CrmLabel[];
  count: number;
  /** Why some of the changes were not saved, in the server's words; absent when every one was. */
  failed?: string;
}

/** The toast a page shows after Save: "Labels updated on 2 records: added VIP; removed Cold." */
export function labelsSavedSummary(event: LabelsSaved): string {
  const records = `${event.count} record${event.count === 1 ? '' : 's'}`;
  const parts = [
    event.added.length ? `added ${event.added.map(l => l.name).join(', ')}` : '',
    event.removed.length ? `removed ${event.removed.map(l => l.name).join(', ')}` : '',
  ].filter(Boolean);
  return `Labels updated on ${records}: ${parts.join('; ')}.`;
}

/** The toast itself: a warning with the server's reason when some of the changes were refused. */
export function labelsSavedToast(event: LabelsSaved): { severity: string; summary: string; detail?: string; life?: number } {
  return event.failed
    ? { severity: 'warn', summary: labelsSavedSummary(event), detail: `Not every change was saved: ${event.failed}`, life: 6000 }
    : { severity: 'success', summary: labelsSavedSummary(event) };
}

/**
 * Assign Label: every label with a checkbox, those the selected records carry checked when it opens (a label only
 * some of them carry shows as partly checked and is left as it is unless it is clicked). Unchecking one, or its X
 * above the list, takes it off the records on Save; the label itself stays in the list for every other record.
 *
 * The labels and what the records carry are read from the server when it opens, with a loader, and Save writes to the
 * server: the dialog closes once the server has answered every change. When nothing was saved it stays open with the
 * server's reason; when only some were, it closes and `labelsSaved` carries the reason for the page's toast.
 */
@Component({
  selector: 'app-assign-label-dialog',
  standalone: true,
  imports: [CommonModule, FormsModule, DialogModule, ButtonModule],
  templateUrl: './assign-label-dialog.component.html',
  styleUrl: './assign-label-dialog.component.scss',
})
export class AssignLabelDialogComponent implements OnChanges, OnDestroy {
  @Input() visible = false;
  @Output() visibleChange = new EventEmitter<boolean>();

  @Input({ required: true }) recordType!: LabelRecordType;
  @Input() selectedIds: string[] = [];

  @Output() labelsSaved = new EventEmitter<LabelsSaved>();

  searchQuery = '';
  /** Every label on the server, read when the dialog opens. */
  labels: CrmLabel[] = [];
  /** The labels and the records' assignments are being read. */
  loading = false;
  /** Why they were not read; shown with Try again. */
  loadError = '';
  /** A label is being found or made from the search box. */
  creating = false;
  /** Save is sending the changes. */
  saving = false;
  /** Why the last Create or Save did not go through, in the server's words. */
  saveError = '';

  /** What the selected records carried on the server when the dialog read them. */
  private assignments: CrmLabelAssignment[] = [];
  /** Each label's state when the dialog opened, and as the user has set it since. */
  private initial = new Map<string, LabelState>();
  private current = new Map<string, LabelState>();
  /** The selection the state was read for, so a new array with the same ids reads nothing again. */
  private loadedFor = '';
  private request?: Subscription;
  private write?: Subscription;

  constructor(private api: LabelApiService) {}

  ngOnChanges(changes: SimpleChanges): void {
    // Read what the records carry when it opens, and when the selection itself changes while open.
    // The lists pass [selectedIds]="getSelectedIds()", a new array on every change detection: reading
    // again on each one put back what the records carry over every box the user had just ticked, so
    // nothing ever counted as a change and Save did nothing.
    const opened = !!changes['visible'] && this.visible && !changes['visible'].previousValue;
    if (this.visible && (opened || this.selectionKey() !== this.loadedFor)) {
      this.searchQuery = '';
      this.saveError = '';
      this.load();
    }
  }

  ngOnDestroy(): void {
    this.request?.unsubscribe();
    this.write?.unsubscribe();
  }

  get filteredLabels(): CrmLabel[] {
    const q = this.searchQuery.trim().toLowerCase();
    return q ? this.labels.filter(l => l.name.toLowerCase().includes(q)) : this.labels;
  }

  get showCreateOption(): boolean {
    const q = this.searchQuery.trim();
    if (!q || this.loading || this.loadError) return false;
    return !this.labels.some(l => l.name.toLowerCase() === q.toLowerCase());
  }

  /** The labels shown as chips above the list: those checked, or partly checked. */
  get chosenLabels(): CrmLabel[] {
    return this.labels.filter(l => this.stateOf(l) !== 'none');
  }

  stateOf(label: CrmLabel): LabelState {
    return this.current.get(label.id) ?? 'none';
  }

  get hasChanges(): boolean {
    return this.labels.some(l => (this.initial.get(l.id) ?? 'none') !== this.stateOf(l));
  }

  /** Save can be pressed: the labels were read, something changed, and nothing is on its way. */
  get canSave(): boolean {
    return this.hasChanges && this.selectedIds.length > 0 && !this.loading && !this.loadError && !this.saving && !this.creating;
  }

  /** Checked → unchecked; unchecked or partly checked → checked on every selected record. */
  toggle(label: CrmLabel): void {
    this.current.set(label.id, this.stateOf(label) === 'all' ? 'none' : 'all');
  }

  remove(label: CrmLabel, event?: Event): void {
    event?.stopPropagation();
    this.current.set(label.id, 'none');
  }

  /** The label named in the search box: the server's own when it has one by that name, else a new one; checked. */
  createAndSelectLabel(): void {
    const name = this.searchQuery.trim();
    if (!name || this.creating || this.saving) return;
    this.creating = true;
    this.saveError = '';
    this.write = this.api.findOrCreate(name).pipe(finalize(() => { this.creating = false; })).subscribe({
      next: label => {
        if (!this.labels.some(l => l.id === label.id)) {
          this.labels = [...this.labels, label].sort((a, b) => a.name.localeCompare(b.name));
        }
        this.current.set(label.id, 'all');
        this.searchQuery = '';
      },
      error: err => { this.saveError = `The label was not created: ${labelErrorText(err)}`; },
    });
  }

  cancel(): void {
    if (this.saving) return;
    this.close();
  }

  save(): void {
    if (!this.canSave) return;
    // Only what the user changed: a label left partly checked keeps each record as it was.
    const added = this.labels.filter(l => this.stateOf(l) === 'all' && this.initial.get(l.id) !== 'all');
    const removed = this.labels.filter(l => this.stateOf(l) === 'none' && (this.initial.get(l.id) ?? 'none') !== 'none');
    const count = this.selectedIds.length;
    this.saving = true;
    this.saveError = '';
    this.write = this.api.saveChanges(this.recordType, this.selectedIds, this.assignments, added.map(l => l.id), removed.map(l => l.id))
      .pipe(finalize(() => { this.saving = false; }))
      .subscribe({
        next: outcome => {
          const failed = outcome.failures.join(' ');
          const landed: LabelsSaved = {
            added: added.filter(l => outcome.added.includes(l.id)),
            removed: removed.filter(l => outcome.removed.includes(l.id)),
            count,
            ...(failed ? { failed } : {}),
          };
          if (!landed.added.length && !landed.removed.length) {
            // Nothing changed on the server: the ticks stay, so the user can try again.
            this.saveError = failed || 'Nothing was saved.';
            return;
          }
          this.close();
          this.labelsSaved.emit(landed);
        },
        error: err => { this.saveError = labelErrorText(err); },
      });
  }

  onVisibleChange(visible: boolean): void {
    if (!visible) { this.cancel(); }
  }

  /** Reads the labels and what the selected records carry, from the server. */
  load(): void {
    this.request?.unsubscribe();
    this.loadedFor = this.selectionKey();
    this.labels = [];
    this.assignments = [];
    this.initial = new Map();
    this.current = new Map();
    this.loadError = '';
    this.loading = true;
    const ids = [...this.selectedIds];
    this.request = forkJoin([this.api.labels(), this.api.assignmentsOf(this.recordType, ids)])
      .pipe(finalize(() => { this.loading = false; }))
      .subscribe({
        next: ([labels, assignments]) => {
          this.labels = labels;
          this.assignments = assignments;
          const counts = new Map<string, Set<string>>();
          assignments.forEach(a => {
            const holders = counts.get(a.labelId) ?? new Set<string>();
            holders.add(a.recordId.toLowerCase());
            counts.set(a.labelId, holders);
          });
          counts.forEach((holders, labelId) => this.initial.set(labelId, holders.size >= ids.length ? 'all' : 'some'));
          this.current = new Map(this.initial);
        },
        error: err => { this.loadError = labelErrorText(err); },
      });
  }

  private selectionKey(): string {
    return `${this.recordType}|${[...this.selectedIds].sort().join(',')}`;
  }

  private close(): void {
    this.request?.unsubscribe();
    this.loadedFor = '';
    this.searchQuery = '';
    this.saveError = '';
    this.visible = false;
    this.visibleChange.emit(false);
  }
}
