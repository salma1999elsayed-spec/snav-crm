import { HttpClientTestingModule, HttpTestingController, TestRequest } from '@angular/common/http/testing';
import { TestBed } from '@angular/core/testing';
import { firstValueFrom } from 'rxjs';
import { CrmRecordFile, CrmRecordNote, MAX_SERVER_FILE_BYTES, RecordAttachmentsService } from './record-attachments.service';
import { CrmRecordNotesComponent } from './crm-record-notes.component';
import { CrmRecordFilesComponent } from './crm-record-files.component';

const OPP = '00000000-0000-4000-8000-0000000000f1';
const NOTE = '00000000-0000-4000-8000-0000000000e1';
const FILE = '00000000-0000-4000-8000-0000000000d1';

/** The upload reads the file first (asynchronously); waits until it goes out. */
async function nextUpload(http: HttpTestingController): Promise<TestRequest[]> {
  let uploads: TestRequest[] = [];
  for (let i = 0; i < 50 && !uploads.length; i++) {
    await new Promise(r => setTimeout(r, 10));
    uploads = http.match(r => r.method === 'POST' && r.url.endsWith('Attachments/v1/'));
  }
  return uploads;
}

describe('RecordAttachmentsService', () => {
  let http: HttpTestingController;
  let service: RecordAttachmentsService;

  beforeEach(() => {
    TestBed.configureTestingModule({ imports: [HttpClientTestingModule] });
    http = TestBed.inject(HttpTestingController);
    service = TestBed.inject(RecordAttachmentsService);
  });

  afterEach(() => http.verify());

  describe('notes', () => {
    it('reads a record\'s notes from the server, newest first, marking the ones another user wrote', () => {
      let notes: CrmRecordNote[] = [];
      service.notes('opportunity', OPP).subscribe(n => notes = n);
      const req = http.expectOne(r => r.url.endsWith('Notes/v1/GetAll'));
      expect(req.request.body).toEqual({ opportunityId: OPP });
      req.flush({ status: 200, data: { items: [
        { id: 'n1', title: 'Old', body: 'a', createdBy: 'Omar', createdAt: '2026-01-01T09:00:00Z' },
        { id: 'n2', title: 'New', body: 'b', createdBy: 'Omar', createdAt: '2026-02-01T09:00:00Z' },
      ] } });
      expect(notes.map(n => [n.id, n.isMine])).toEqual([['n2', false], ['n1', false]]);
    });

    it('creates, edits and deletes a note on the server, titling an untitled one from its text', () => {
      let saved: CrmRecordNote | undefined;
      service.createNote('opportunity', OPP, '', 'Asked for 10% off\nby Friday').subscribe(n => saved = n);
      const add = http.expectOne(r => r.method === 'POST' && r.url.endsWith('Notes/v1/'));
      expect(add.request.body).toEqual({ title: 'Asked for 10% off', body: 'Asked for 10% off\nby Friday', opportunityId: OPP });
      add.flush({ status: 200, data: { id: NOTE, title: 'Asked for 10% off', body: 'x' } });
      expect(saved?.id).toBe(NOTE);

      service.updateNote(NOTE, 'Discount', 'v2').subscribe();
      const put = http.expectOne(r => r.method === 'PUT' && r.url.endsWith('Notes/v1/'));
      expect(put.request.body).toEqual({ id: NOTE, title: 'Discount', body: 'v2' });
      put.flush({ status: 200, data: { id: NOTE } });

      service.deleteNote(NOTE).subscribe();
      http.expectOne(r => r.method === 'DELETE' && r.url.endsWith(`Notes/v1/${NOTE}`)).flush({ status: 200 });
    });

    it('fails with the server\'s reason when it refuses a note', () => {
      let error: any;
      service.createNote('lead', OPP, 'T', 'B').subscribe({ error: e => error = e });
      http.expectOne(r => r.method === 'POST' && r.url.endsWith('Notes/v1/'))
        .flush({ status: 400, data: null, title: 'Validation failed', errors: { Title: 'Title is too long.' } });
      expect(error?.error?.errors).toEqual({ Title: 'Title is too long.' });
    });

    it('asks nothing of the server for a record it does not hold', () => {
      let error: any;
      service.notes('lead', 'lead-local-1').subscribe({ error: e => error = e });
      expect(error?.message).toMatch(/not on the server/);
      http.expectNone(() => true);
    });
  });

  describe('files', () => {
    it('reads a record\'s files from the server, newest first', () => {
      let files: CrmRecordFile[] = [];
      service.files('case', OPP).subscribe(f => files = f);
      const req = http.expectOne(r => r.url.endsWith('Attachments/v1/GetAll'));
      expect(req.request.body).toEqual({ caseId: OPP });
      req.flush({ status: 200, data: { items: [
        { id: 'f1', fileName: 'a.pdf', fileSize: 10, contentType: 'application/pdf', createdAt: '2026-01-01T00:00:00Z' },
        { id: 'f2', fileName: 'b.txt', fileSize: 2, createdAt: '2026-03-01T00:00:00Z' },
      ] } });
      expect(files.map(f => [f.id, f.name, f.type])).toEqual([['f2', 'b.txt', 'application/octet-stream'], ['f1', 'a.pdf', 'application/pdf']]);
    });

    it('sends the file as a data: URL in fileUrl, and no bytes field, which the gateway does not bind', async () => {
      const uploading = firstValueFrom(service.upload('opportunity', OPP, new File(['hello'], 'quote.txt', { type: 'text/plain' })));
      const uploads = await nextUpload(http);
      expect(uploads.length).toBe(1);
      const body = uploads[0].request.body;
      expect(body.content).toBeUndefined();
      expect(body).toEqual(jasmine.objectContaining({
        fileName: 'quote.txt', fileUrl: 'data:text/plain;base64,' + btoa('hello'), fileSize: 5, contentType: 'text/plain', opportunityId: OPP,
      }));
      uploads[0].flush({ status: 200, data: { id: FILE, fileName: 'quote.txt', fileSize: 5, contentType: 'text/plain' } });
      expect((await uploading).id).toBe(FILE);
    });

    it('refuses a file over the server\'s 3 MB limit without sending it', async () => {
      const big = { name: 'huge.zip', size: MAX_SERVER_FILE_BYTES + 1, type: 'application/zip' } as File;
      await expectAsync(firstValueFrom(service.upload('lead', OPP, big))).toBeRejectedWithError(/larger than 3 MB/);
      http.expectNone(() => true);
    });

    it('reads a file\'s bytes from the server', async () => {
      const meta: CrmRecordFile = { id: FILE, recordType: 'lead', recordId: OPP, name: 'q.txt', size: 5, type: 'text/plain', uploadedAt: '', uploadedBy: '' };
      const reading = firstValueFrom(service.content(meta));
      http.expectOne(r => r.url.endsWith('Attachments/v1/GetContent'))
        .flush({ status: 200, data: { fileName: 'q.txt', contentType: 'text/plain', content: btoa('hello') } });
      expect(await (await reading).text()).toBe('hello');
    });

    it('fails a delete the server answers with a refusal inside a 200', () => {
      let error: any;
      service.deleteFile(FILE).subscribe({ error: e => error = e });
      http.expectOne(r => r.method === 'DELETE' && r.url.endsWith(`Attachments/v1/${FILE}`)).flush({ status: 403, title: 'Not yours' });
      expect(error?.error?.title).toBe('Not yours');
    });
  });
});

describe('CrmRecordNotesComponent', () => {
  let http: HttpTestingController;

  beforeEach(() => {
    TestBed.configureTestingModule({ imports: [HttpClientTestingModule, CrmRecordNotesComponent] });
    http = TestBed.inject(HttpTestingController);
  });

  afterEach(() => http.verify());

  function create() {
    const fixture = TestBed.createComponent(CrmRecordNotesComponent);
    fixture.componentInstance.recordType = 'lead';
    fixture.componentInstance.recordId = OPP;
    fixture.componentInstance.ngOnChanges();
    fixture.detectChanges();
    return fixture;
  }

  it('shows a loader, then the server\'s reason with Try again, then the notes', () => {
    const fixture = create();
    const el: HTMLElement = fixture.nativeElement;
    expect(el.querySelector('[data-test="notes-loading"]')).not.toBeNull();

    http.expectOne(r => r.url.endsWith('Notes/v1/GetAll')).flush({ status: 500, title: 'Database down' }, { status: 500, statusText: 'Error' });
    fixture.detectChanges();
    expect(el.querySelector('[data-test="notes-error"]')?.textContent).toContain('Database down');

    (el.querySelector('[data-test="notes-error"] a') as HTMLElement).click();
    http.expectOne(r => r.url.endsWith('Notes/v1/GetAll')).flush({ status: 200, data: { items: [{ id: NOTE, title: 'Kick-off', body: 'Met the CFO' }] } });
    fixture.detectChanges();
    expect(el.querySelector('[data-test="notes-error"]')).toBeNull();
    expect(el.textContent).toContain('Kick-off');
  });

  it('saves a note on the server and reads the list again; a refusal keeps the draft and says why', () => {
    const fixture = create();
    const notes = fixture.componentInstance;
    http.expectOne(r => r.url.endsWith('Notes/v1/GetAll')).flush({ status: 200, data: { items: [] } });

    notes.startNew();
    notes.draftBody = 'Call back on Monday';
    notes.save();
    expect(notes.saving).toBeTrue();
    http.expectOne(r => r.method === 'POST' && r.url.endsWith('Notes/v1/')).flush({ status: 400, data: null, title: 'Refused' });
    expect(notes.saving).toBeFalse();
    expect(notes.editing).toBeTrue();
    expect(notes.error).toContain('Refused');
    expect(notes.notes).toEqual([]);

    notes.save();
    http.expectOne(r => r.method === 'POST' && r.url.endsWith('Notes/v1/')).flush({ status: 200, data: { id: NOTE } });
    expect(notes.editing).toBeFalse();
    http.expectOne(r => r.url.endsWith('Notes/v1/GetAll')).flush({ status: 200, data: { items: [{ id: NOTE, title: 'Call back on Monday', body: 'Call back on Monday' }] } });
    expect(notes.notes.map(n => n.id)).toEqual([NOTE]);
  });
});

describe('CrmRecordFilesComponent', () => {
  let http: HttpTestingController;

  beforeEach(() => {
    TestBed.configureTestingModule({ imports: [HttpClientTestingModule, CrmRecordFilesComponent] });
    http = TestBed.inject(HttpTestingController);
  });

  afterEach(() => http.verify());

  it('shows a loader, then the server\'s reason with Try again; nothing is listed from an earlier read', () => {
    const fixture = TestBed.createComponent(CrmRecordFilesComponent);
    fixture.componentInstance.recordType = 'account';
    fixture.componentInstance.recordId = OPP;
    fixture.componentInstance.ngOnChanges();
    fixture.detectChanges();
    const el: HTMLElement = fixture.nativeElement;
    expect(el.querySelector('[data-test="files-loading"]')).not.toBeNull();
    http.expectOne(r => r.url.endsWith('Attachments/v1/GetAll')).flush({ status: 200, data: { items: [{ id: FILE, fileName: 'a.txt', fileSize: 1 }] } });
    fixture.detectChanges();
    expect(el.textContent).toContain('a.txt');

    fixture.componentInstance.load();
    http.expectOne(r => r.url.endsWith('Attachments/v1/GetAll')).error(new ProgressEvent('error'), { status: 0 });
    fixture.detectChanges();
    expect(el.querySelector('[data-test="files-error"]')?.textContent).toContain('could not be reached');
    expect(el.textContent).not.toContain('a.txt');
  });

  it('uploads to the server and reads the list again; a refused upload says why', async () => {
    const fixture = TestBed.createComponent(CrmRecordFilesComponent);
    const files = fixture.componentInstance;
    files.recordType = 'lead';
    files.recordId = OPP;
    files.ngOnChanges();
    http.expectOne(r => r.url.endsWith('Attachments/v1/GetAll')).flush({ status: 200, data: { items: [] } });

    const input = { files: [new File(['x'], 'bad.txt', { type: 'text/plain' })], value: 'bad.txt' } as unknown as HTMLInputElement;
    const picking = files.onPick({ target: input } as unknown as Event);
    expect(files.busy).toBeTrue();
    (await nextUpload(http))[0].flush({ status: 400, data: null, title: 'Virus found' });
    await picking;
    expect(files.busy).toBeFalse();
    expect(files.error).toContain('Virus found');
    http.expectNone(r => r.url.endsWith('Attachments/v1/GetAll'));

    const input2 = { files: [new File(['ok'], 'good.txt', { type: 'text/plain' })], value: 'good.txt' } as unknown as HTMLInputElement;
    const picking2 = files.onPick({ target: input2 } as unknown as Event);
    (await nextUpload(http))[0].flush({ status: 200, data: { id: FILE, fileName: 'good.txt', fileSize: 2 } });
    await picking2;
    http.expectOne(r => r.url.endsWith('Attachments/v1/GetAll')).flush({ status: 200, data: { items: [{ id: FILE, fileName: 'good.txt', fileSize: 2 }] } });
    expect(files.files.map(f => f.name)).toEqual(['good.txt']);
    expect(files.error).toBe('');
  });
});
