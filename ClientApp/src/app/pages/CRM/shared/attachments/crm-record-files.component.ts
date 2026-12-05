import { CommonModule } from '@angular/common';
import { Component, DestroyRef, Input, OnChanges, inject } from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { Subscription, firstValueFrom } from 'rxjs';
import { CrmRecordFile, CrmRecordType, RecordAttachmentsService, attachmentErrorText, saveBlob } from './record-attachments.service';
import { CrmDatePipe } from '../crm-date.pipe';

/**
 * Files attached to a record: upload (the real file), download, remove. The list is the server's, read when the card
 * shows (a loader while it waits; the server's reason and Try again when it cannot be read). A change goes to the
 * server and the list is read again; a refusal says why and changes nothing. Drops into any card.
 */
@Component({
  selector: 'crm-record-files',
  standalone: true,
  imports: [CrmDatePipe, CommonModule],
  template: `
    <div class="d-flex justify-content-between align-items-center mb-3">
      <span class="fw-bold small">{{ title }}<ng-container *ngIf="!loading && !loadError"> ({{ files.length }})</ng-container></span>
      <button type="button" class="crf-icon-btn" title="Upload Files" [disabled]="busy || loading || !!loadError" (click)="picker.click()">
        <i class="pi" [ngClass]="busy ? 'pi-spin pi-spinner' : 'pi-upload'"></i>
      </button>
      <input #picker type="file" multiple hidden (change)="onPick($event)">
    </div>

    <div *ngIf="error" class="crf-error small mb-2" role="alert">
      <i class="pi pi-exclamation-triangle me-1"></i>{{ error }}
    </div>

    <div *ngIf="loading" class="text-center text-muted small py-3" data-test="files-loading">
      <i class="pi pi-spin pi-spinner me-1"></i>Loading files…
    </div>

    <div *ngIf="loadError && !loading" class="crf-error small" role="alert" data-test="files-error">
      The files could not be read from the server: {{ loadError }}
      <a href="javascript:void(0)" (click)="load()">Try again</a>
    </div>

    <ng-container *ngIf="!loading && !loadError">
      <div *ngFor="let f of visible; trackBy: trackById" class="d-flex align-items-center gap-2 py-2 border-bottom">
        <i class="pi text-muted" [ngClass]="iconFor(f)"></i>
        <div class="flex-grow-1 overflow-hidden">
          <a href="javascript:void(0)" class="small fw-bold d-block text-truncate" [title]="'Download ' + f.name"
            (click)="open(f)">{{ f.name }}</a>
          <div class="text-muted" style="font-size:11px;">
            {{ sizeLabel(f.size) }}{{ f.uploadedAt ? ' · ' : '' }}{{ f.uploadedAt | crmDate:'mediumDate' }}{{ f.uploadedBy ? ' · ' + f.uploadedBy : '' }}
          </div>
        </div>
        <button type="button" class="crf-icon-btn" title="Remove" [disabled]="busy" (click)="remove(f)">
          <i class="pi pi-times" style="font-size:11px;"></i>
        </button>
      </div>

      <div *ngIf="files.length === 0" class="text-center text-muted small py-3">No files uploaded yet.</div>

      <a *ngIf="limit && files.length > limit" href="javascript:void(0)" class="small mt-2 d-block text-center"
        (click)="showAll = !showAll">{{ showAll ? 'Show less' : 'View All (' + files.length + ')' }}</a>
    </ng-container>
  `,
  styles: [`
    .crf-icon-btn { background: none; border: none; color: var(--brand-primary); cursor: pointer; padding: 4px 6px; border-radius: 50%; }
    .crf-icon-btn:hover:not([disabled]) { background: var(--brand-primary-tint); }
    .crf-icon-btn[disabled] { color: var(--brand-text-disabled); cursor: default; }
    .crf-error { color: var(--brand-danger); background: var(--brand-danger-tint); border-radius: 6px; padding: 6px 8px; }
  `],
})
export class CrmRecordFilesComponent implements OnChanges {
  @Input({ required: true }) recordType!: CrmRecordType;
  @Input({ required: true }) recordId = '';
  @Input() title = 'Files';
  /** How many to show before "View All"; 0 shows every file. */
  @Input() limit = 3;

  files: CrmRecordFile[] = [];
  showAll = false;
  /** An upload, download or removal is on its way. */
  busy = false;
  /** Why the last upload, download or removal failed. */
  error = '';
  loading = false;
  /** Why the list could not be read. */
  loadError = '';

  private readonly store = inject(RecordAttachmentsService);
  private readonly destroyRef = inject(DestroyRef);
  private sub?: Subscription;

  get visible(): CrmRecordFile[] {
    return this.limit && !this.showAll ? this.files.slice(0, this.limit) : this.files;
  }

  ngOnChanges(): void {
    this.error = '';
    this.load();
  }

  /** Reads the record's files from the server. */
  load(): void {
    this.sub?.unsubscribe();
    this.files = [];
    this.loadError = '';
    if (!this.recordId) { this.loading = false; return; }
    this.loading = true;
    this.sub = this.store.files(this.recordType, this.recordId)
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe({
        next: list => { this.files = list; this.loading = false; },
        error: err => { this.loading = false; this.loadError = attachmentErrorText(err); },
      });
  }

  async onPick(event: Event): Promise<void> {
    const input = event.target as HTMLInputElement;
    const picked = Array.from(input.files ?? []);
    input.value = '';  // so picking the same file again still fires change
    if (!picked.length || !this.recordId || this.busy) { return; }

    this.busy = true;
    this.error = '';
    const failed: string[] = [];
    let uploaded = 0;
    for (const file of picked) {
      try {
        await firstValueFrom(this.store.upload(this.recordType, this.recordId, file));
        uploaded++;
      } catch (e: any) {
        failed.push(e instanceof Error && /larger than|not on the server/.test(e.message)
          ? e.message : `"${file.name}" was not uploaded: ${attachmentErrorText(e)}`);
      }
    }
    this.busy = false;
    this.error = failed.join(' ');
    if (uploaded) { this.load(); }
  }

  async open(f: CrmRecordFile): Promise<void> {
    if (this.busy) { return; }
    this.error = '';
    this.busy = true;
    try {
      saveBlob(await firstValueFrom(this.store.content(f)), f.name);
    } catch (e: any) {
      this.error = `"${f.name}" could not be downloaded: ${attachmentErrorText(e)}`;
    } finally {
      this.busy = false;
    }
  }

  async remove(f: CrmRecordFile): Promise<void> {
    if (this.busy || !confirm(`Remove "${f.name}"?`)) { return; }
    this.error = '';
    this.busy = true;
    try {
      await firstValueFrom(this.store.deleteFile(f.id));
      this.busy = false;
      this.load();
    } catch (e: any) {
      this.busy = false;
      this.error = `"${f.name}" was not removed: ${attachmentErrorText(e)}`;
    }
  }

  sizeLabel(bytes: number): string {
    if (bytes < 1024) { return `${bytes} B`; }
    if (bytes < 1024 * 1024) { return `${(bytes / 1024).toFixed(1)} KB`; }
    return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
  }

  iconFor(f: CrmRecordFile): string {
    if (f.type.startsWith('image/')) { return 'pi-image'; }
    if (f.type === 'application/pdf') { return 'pi-file-pdf'; }
    if (/sheet|excel|csv/.test(f.type)) { return 'pi-file-excel'; }
    if (/word|document/.test(f.type)) { return 'pi-file-word'; }
    return 'pi-file';
  }

  trackById(_: number, f: CrmRecordFile): string { return f.id; }
}
