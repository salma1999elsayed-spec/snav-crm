import { CommonModule } from '@angular/common';
import { Component, DestroyRef, Input, OnChanges, inject } from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { FormsModule } from '@angular/forms';
import { Observable, Subscription } from 'rxjs';
import { CrmRecordNote, CrmRecordType, RecordAttachmentsService, attachmentErrorText } from './record-attachments.service';
import { CrmDatePipe } from '../crm-date.pipe';

/**
 * Notes on a CRM record: write, edit, delete (your own). The list is the server's, read when the card shows (a loader
 * while it waits; the server's reason and Try again when it cannot be read). A note is saved on the server and the
 * list read again; a refusal says why and keeps nothing. Drops into any card.
 */
@Component({
  selector: 'crm-record-notes',
  standalone: true,
  imports: [CrmDatePipe, CommonModule, FormsModule],
  template: `
    <div class="d-flex justify-content-between align-items-center mb-3">
      <span class="fw-bold small">{{ title }}<ng-container *ngIf="!loading && !loadError"> ({{ notes.length }})</ng-container></span>
      <button type="button" class="crn-icon-btn" title="New Note" *ngIf="!editing" [disabled]="saving || loading || !!loadError" (click)="startNew()">
        <i class="pi pi-plus"></i>
      </button>
    </div>

    <div *ngIf="error" class="crn-error small mb-2" role="alert">
      <i class="pi pi-exclamation-triangle me-1"></i>{{ error }}
    </div>

    <div *ngIf="editing" class="crn-form mb-3">
      <input class="crn-input mb-2" placeholder="Title" maxlength="120" [(ngModel)]="draftTitle" [disabled]="saving">
      <textarea class="crn-input mb-2" rows="4" placeholder="Write a note..." [(ngModel)]="draftBody" [disabled]="saving"></textarea>
      <div class="d-flex justify-content-end gap-2">
        <button type="button" class="crn-btn" [disabled]="saving" (click)="cancel()">Cancel</button>
        <button type="button" class="crn-btn crn-btn-primary" [disabled]="!canSave || saving" (click)="save()">
          <i *ngIf="saving" class="pi pi-spin pi-spinner me-1" style="font-size:11px;"></i>Save
        </button>
      </div>
    </div>

    <div *ngIf="loading" class="text-center text-muted small py-3" data-test="notes-loading">
      <i class="pi pi-spin pi-spinner me-1"></i>Loading notes…
    </div>

    <div *ngIf="loadError && !loading" class="crn-error small" role="alert" data-test="notes-error">
      The notes could not be read from the server: {{ loadError }}
      <a href="javascript:void(0)" (click)="load()">Try again</a>
    </div>

    <ng-container *ngIf="!loading && !loadError">
      <div *ngFor="let n of visible; trackBy: trackById" class="py-2 border-bottom">
        <div class="d-flex align-items-start gap-2">
          <div class="flex-grow-1 overflow-hidden">
            <div class="small fw-bold crn-title crm-text-break">{{ n.title || 'Untitled note' }}</div>
            <!-- A three-line preview; View more opens the whole note in place. -->
            <div #body class="crn-body small text-muted crm-text-wrap" [class.crn-body-open]="expanded.has(n.id)">{{ n.body }}</div>
            <button *ngIf="expanded.has(n.id) || isLong(n) || cutOff(body)" type="button" class="crn-more"
              [attr.aria-expanded]="expanded.has(n.id)" (click)="toggle(n.id)">
              {{ expanded.has(n.id) ? 'View less' : 'View more' }}
              <i class="pi" [ngClass]="expanded.has(n.id) ? 'pi-chevron-up' : 'pi-chevron-down'" aria-hidden="true"></i>
            </button>
            <div class="text-muted" style="font-size:11px;">
              {{ (n.updatedAt || n.createdAt) | crmDate:'medium' }} · {{ n.createdBy }}{{ n.updatedAt ? ' · edited' : '' }}
            </div>
          </div>
          <button type="button" class="crn-icon-btn" title="Edit" *ngIf="n.isMine !== false" [disabled]="saving" (click)="startEdit(n)">
            <i class="pi pi-pencil" style="font-size:11px;"></i>
          </button>
          <button type="button" class="crn-icon-btn" title="Delete" *ngIf="n.isMine !== false" [disabled]="saving" (click)="remove(n)">
            <i class="pi pi-trash" style="font-size:11px;"></i>
          </button>
        </div>
      </div>

      <div *ngIf="notes.length === 0 && !editing" class="text-center text-muted small py-3">No notes yet.</div>

      <a *ngIf="limit && notes.length > limit" href="javascript:void(0)" class="small mt-2 d-block text-center"
        (click)="showAll = !showAll">{{ showAll ? 'Show less' : 'View All (' + notes.length + ')' }}</a>
    </ng-container>
  `,
  styles: [`
    .crn-icon-btn { background: none; border: none; color: var(--brand-primary); cursor: pointer; padding: 4px 6px; border-radius: 50%; }
    .crn-icon-btn:hover:not([disabled]) { background: var(--brand-primary-tint); }
    .crn-icon-btn[disabled] { color: var(--brand-text-disabled); cursor: default; }
    .crn-error { color: var(--brand-danger); background: var(--brand-danger-tint); border-radius: 6px; padding: 6px 8px; }
    .crn-input { width: 100%; border: 1px solid var(--brand-border-strong); border-radius: 4px; padding: 6px 8px; font-size: 13px; }
    .crn-input:focus { outline: none; border-color: var(--brand-primary); box-shadow: 0 0 0 1px var(--brand-primary); }
    .crn-btn { border: 1px solid var(--brand-border-strong); background: #fff; border-radius: 4px; padding: 4px 12px; font-size: 12px; cursor: pointer; }
    .crn-btn-primary { background: var(--brand-primary); border-color: var(--brand-primary); color: #fff; }
    .crn-btn[disabled] { opacity: .5; cursor: default; }
    .crn-title { overflow-wrap: anywhere; word-break: break-word; }
    .crn-body { white-space: pre-wrap; overflow-wrap: anywhere; word-break: break-word;
      display: -webkit-box; -webkit-line-clamp: 3; -webkit-box-orient: vertical; overflow: hidden; }
    .crn-body.crn-body-open { display: block; -webkit-line-clamp: unset; overflow: visible; }
    .crn-more { background: none; border: none; padding: 0; margin: 2px 0; font-size: 12px; color: var(--brand-primary); cursor: pointer;
      display: inline-flex; align-items: center; gap: 4px; }
    .crn-more .pi { font-size: 9px; }
    .crn-more:hover { text-decoration: underline; }
  `],
})
export class CrmRecordNotesComponent implements OnChanges {
  /** Notes opened past their three-line preview. */
  expanded = new Set<string>();
  /** Whether a note runs past its preview (about three lines). */
  isLong(note: { body?: string | null }): boolean {
    const body = note.body || '';
    return body.length > 120 || body.split('\n').length > 3;
  }
  /** Whether the preview hides part of the note: a long line wraps past three lines in a narrow card. */
  cutOff(el: HTMLElement | null | undefined): boolean {
    return !!el && el.scrollHeight > el.clientHeight + 1;
  }
  toggle(id: string): void {
    if (this.expanded.has(id)) { this.expanded.delete(id); } else { this.expanded.add(id); }
  }

  @Input({ required: true }) recordType!: CrmRecordType;
  @Input({ required: true }) recordId = '';
  @Input() title = 'Notes';
  /** How many to show before "View All"; 0 shows every note. */
  @Input() limit = 3;

  notes: CrmRecordNote[] = [];
  showAll = false;
  editing = false;
  editingId: string | null = null;
  draftTitle = '';
  draftBody = '';
  loading = false;
  /** Why the list could not be read. */
  loadError = '';
  /** A save or delete is on its way. */
  saving = false;
  /** Why the last save or delete was refused. */
  error = '';

  private readonly store = inject(RecordAttachmentsService);
  private readonly destroyRef = inject(DestroyRef);
  private sub?: Subscription;

  get visible(): CrmRecordNote[] {
    return this.limit && !this.showAll ? this.notes.slice(0, this.limit) : this.notes;
  }

  get canSave(): boolean {
    return !!(this.draftTitle.trim() || this.draftBody.trim());
  }

  ngOnChanges(): void {
    this.error = '';
    this.cancel();
    this.load();
  }

  /** Reads the record's notes from the server. */
  load(): void {
    this.sub?.unsubscribe();
    this.notes = [];
    this.loadError = '';
    if (!this.recordId) { this.loading = false; return; }
    this.loading = true;
    this.sub = this.store.notes(this.recordType, this.recordId)
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe({
        next: list => { this.notes = list; this.loading = false; },
        error: err => { this.loading = false; this.loadError = attachmentErrorText(err); },
      });
  }

  startNew(): void {
    this.error = '';
    this.editing = true;
    this.editingId = null;
    this.draftTitle = '';
    this.draftBody = '';
  }

  startEdit(note: CrmRecordNote): void {
    this.error = '';
    this.editing = true;
    this.editingId = note.id;
    this.draftTitle = note.title;
    this.draftBody = note.body;
  }

  cancel(): void {
    this.editing = false;
    this.editingId = null;
  }

  /** Saves the note on the server; the list is read again once it has it. A refusal keeps the draft open, with why. */
  save(): void {
    if (!this.canSave || !this.recordId || this.saving) { return; }
    const save$: Observable<unknown> = this.editingId
      ? this.store.updateNote(this.editingId, this.draftTitle, this.draftBody)
      : this.store.createNote(this.recordType, this.recordId, this.draftTitle, this.draftBody);
    this.run(save$, 'The note was not saved', () => this.cancel());
  }

  remove(note: CrmRecordNote): void {
    if (this.saving || !confirm(`Delete "${note.title || 'this note'}"?`)) { return; }
    this.run(this.store.deleteNote(note.id), 'The note was not deleted', () => {
      if (this.editingId === note.id) { this.cancel(); }
    });
  }

  private run(write$: Observable<unknown>, failure: string, done: () => void): void {
    this.saving = true;
    this.error = '';
    write$.pipe(takeUntilDestroyed(this.destroyRef)).subscribe({
      next: () => undefined,
      complete: () => { this.saving = false; done(); this.load(); },
      error: err => { this.saving = false; this.error = `${failure}: ${attachmentErrorText(err)}`; },
    });
  }

  trackById(_: number, n: CrmRecordNote): string { return n.id; }
}
