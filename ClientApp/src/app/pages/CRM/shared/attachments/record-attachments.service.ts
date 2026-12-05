import { HttpClient } from '@angular/common/http';
import { Injectable } from '@angular/core';
import { Observable, defer, from, map, switchMap } from 'rxjs';

import { getUrl } from 'src/environments/environment';
import { unwrapEnvelope, unwrapItems } from '../../api/crm-api.contract';
import { GUID_PATTERN, serverTimestamp } from '../../crm-payload.util';
import { catalogErrorText } from '../../products/catalog.service';
import { isCurrentUser, userDisplayName } from '../user-display.util';
import { postGetAll } from '../../api/crm-get-all';

/** The records that carry notes and files. */
export type CrmRecordType = 'lead' | 'opportunity' | 'contact' | 'account' | 'campaign' | 'case';

/** A file attached to a record, as the server keeps it (CRMAttachments). */
export interface CrmRecordFile {
  id: string;
  recordType: CrmRecordType;
  recordId: string;
  name: string;
  size: number;
  type: string;
  uploadedAt: string;
  uploadedBy: string;
}

/** A note on a record, as the server keeps it (CRMNotes). */
export interface CrmRecordNote {
  id: string;
  recordType: CrmRecordType;
  recordId: string;
  title: string;
  body: string;
  createdAt: string;
  createdBy: string;
  updatedAt?: string;
  /** False for a note another user wrote: only its author changes it. */
  isMine?: boolean;
}

/**
 * The largest file the server takes: its gRPC messages stop at 4 MB, so CreateAttachment refuses content over 3 MB
 * (AttachmentLimits.MaxContentBytes). Checked here too, so a large file is refused before it is read and sent.
 */
export const MAX_SERVER_FILE_BYTES = 3 * 1024 * 1024;

/** The server's field for each record type's id. */
const RECORD_KEY: Record<CrmRecordType, string> = {
  lead: 'leadId', opportunity: 'opportunityId', contact: 'contactId',
  account: 'accountId', campaign: 'campaignId', case: 'caseId',
};

/** Why a notes or files call failed, in the server's words. */
export function attachmentErrorText(err: unknown, fallback = 'The server did not answer.'): string {
  return catalogErrorText(err, fallback);
}

/**
 * Notes and files attached to CRM records (leads, opportunities, contacts, accounts, campaigns, cases), on the
 * server only (CRMNotes, CRMAttachments). Each list is read when a card shows it; a write goes to the server and the
 * card reads the list again. Nothing is kept on this device: a write the server refuses fails with its reason.
 */
@Injectable({ providedIn: 'root' })
export class RecordAttachmentsService {

  constructor(private http: HttpClient) { }

  // ── notes ──────────────────────────────────────────────────────────────

  /** The record's notes, newest first (Notes/GetAll by the record's id). */
  notes(recordType: CrmRecordType, recordId: string): Observable<CrmRecordNote[]> {
    return defer(() => postGetAll(this.http, 'Notes', { [RECORD_KEY[recordType]]: requireServerId(recordId) })).pipe(
      map(body => unwrapItems<any>(body).map(row => noteFromServer(row, recordType, recordId))
        .sort((a, b) => b.createdAt.localeCompare(a.createdAt))),
    );
  }

  /** Writes a note on the record; resolves to the server's note. */
  createNote(recordType: CrmRecordType, recordId: string, title: string, body: string): Observable<CrmRecordNote> {
    return defer(() => this.http.post<unknown>(getUrl('Notes'), {
      title: noteTitle(title, body), body: body.trim(), [RECORD_KEY[recordType]]: requireServerId(recordId),
    })).pipe(map(res => noteFromServer(unwrapEnvelope<any>(res), recordType, recordId)));
  }

  updateNote(id: string, title: string, body: string): Observable<void> {
    return this.http.put<unknown>(getUrl('Notes'), { id, title: noteTitle(title, body), body: body.trim() })
      .pipe(map(res => { unwrapEnvelope(res); }));
  }

  deleteNote(id: string): Observable<void> {
    return this.http.delete<unknown>(getUrl('Notes') + id).pipe(map(res => { ensureOk(res); }));
  }

  // ── files ──────────────────────────────────────────────────────────────

  /** The record's files, newest first (Attachments/GetAll by the record's id). */
  files(recordType: CrmRecordType, recordId: string): Observable<CrmRecordFile[]> {
    return defer(() => postGetAll(this.http, 'Attachments', { [RECORD_KEY[recordType]]: requireServerId(recordId) })).pipe(
      map(body => unwrapItems<any>(body).map(row => fileFromServer(row, recordType, recordId))
        .sort((a, b) => b.uploadedAt.localeCompare(a.uploadedAt))),
    );
  }

  /**
   * Uploads a file to the record (POST Attachments, CreateAttachmentRequest) with its bytes as a base64 data: URL
   * in fileUrl: the gateway does not bind the bytes field (content) from JSON, and the service decodes a data: URL
   * there into the stored file. Resolves to the server's file; a file over the server's limit is refused first.
   */
  upload(recordType: CrmRecordType, recordId: string, file: File): Observable<CrmRecordFile> {
    const contentType = file.type || 'application/octet-stream';
    const key = RECORD_KEY[recordType];
    return defer(() => {
      if (file.size > MAX_SERVER_FILE_BYTES) {
        throw new Error(`"${file.name}" is larger than ${MAX_SERVER_FILE_BYTES / (1024 * 1024)} MB, the most the server takes.`);
      }
      requireServerId(recordId);
      return from(toBase64(file));
    }).pipe(
      switchMap(base64 => this.http.post<unknown>(getUrl('Attachments'), {
        fileName: file.name || 'file',
        fileUrl: `data:${contentType};base64,${base64}`,
        fileSize: file.size,
        contentType,
        description: '',
        [key]: recordId,
      })),
      map(body => fileFromServer(unwrapEnvelope<any>(body), recordType, recordId)),
    );
  }

  /** The file's bytes, from the server (Attachments/GetContent). */
  content(meta: CrmRecordFile): Observable<Blob> {
    return this.http.post<unknown>(getUrl('Attachments') + 'GetContent', { id: meta.id }).pipe(map(body => {
      const data = unwrapEnvelope<any>(body);
      return fromServerContent(data?.content, data?.contentType || meta.type);
    }));
  }

  deleteFile(id: string): Observable<void> {
    return this.http.delete<unknown>(getUrl('Attachments') + id).pipe(map(res => { ensureOk(res); }));
  }
}

/** Hands a file's bytes to the browser to save. */
export function saveBlob(blob: Blob, name: string): void {
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = name;
  a.click();
  URL.revokeObjectURL(url);
}

/** A record the server holds; any other id is refused before a call is made. */
function requireServerId(recordId: string): string {
  if (!GUID_PATTERN.test(recordId || '')) { throw new Error('This record is not on the server.'); }
  return recordId;
}

/** The server requires a title; an untitled note takes the start of its text. */
function noteTitle(title: string, body: string): string {
  return (title.trim() || body.trim().split('\n')[0] || 'Untitled note').slice(0, 255);
}

function noteFromServer(row: any, recordType: CrmRecordType, recordId: string): CrmRecordNote {
  const created = serverTimestamp(row?.createdAt) ?? '';
  const modified = serverTimestamp(row?.lastModified);
  return {
    id: row?.id ?? '', recordType, recordId,
    title: row?.title ?? '', body: row?.body ?? '',
    createdAt: created, createdBy: userDisplayName(row?.createdBy) || 'Unknown user',
    updatedAt: modified && modified !== created ? modified : undefined,
    isMine: isCurrentUser(row?.createdBy),
  };
}

function fileFromServer(row: any, recordType: CrmRecordType, recordId: string): CrmRecordFile {
  return {
    id: row?.id ?? '', recordType, recordId,
    name: row?.fileName ?? 'file', size: Number(row?.fileSize ?? 0), type: row?.contentType || 'application/octet-stream',
    uploadedAt: serverTimestamp(row?.createdAt) ?? '',
    uploadedBy: userDisplayName(row?.createdBy) || '',
  };
}

/** A delete answers with no data, so its status is read here: the gateway reports refusals as HTTP 200. */
function ensureOk(body: unknown): void {
  const status = (body as any)?.status;
  if (typeof status === 'number' && status >= 400) {
    throw { status, error: { status, title: (body as any)?.title ?? null, errors: (body as any)?.errors ?? null } };
  }
}

function toBase64(file: Blob): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result).split(',')[1] ?? '');
    reader.onerror = () => reject(reader.error ?? new Error('Could not read the file.'));
    reader.readAsDataURL(file);
  });
}

/** The file's bytes as the server sends them: base64, or an array of numbers. */
function fromServerContent(content: unknown, type: string): Blob {
  if (Array.isArray(content)) { return new Blob([Uint8Array.from(content as number[])], { type }); }
  const bytes = Uint8Array.from(atob(String(content ?? '')), c => c.charCodeAt(0));
  return new Blob([bytes], { type });
}
