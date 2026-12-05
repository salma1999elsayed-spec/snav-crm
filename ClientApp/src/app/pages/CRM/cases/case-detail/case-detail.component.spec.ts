import { ComponentFixture, TestBed } from '@angular/core/testing';
import { HttpClient } from '@angular/common/http';
import { provideNoopAnimations } from '@angular/platform-browser/animations';
import { ActivatedRoute, convertToParamMap, provideRouter } from '@angular/router';
import { BehaviorSubject, of } from 'rxjs';

import { CrmUsersService } from '../../shared/crm-users.service';
import { rememberUserNames } from '../../shared/user-display.util';
import { CaseServerStub } from '../case-server.testing';
import { caseNumberOf } from '../case-api.service';
import { CaseDetailComponent } from './case-detail.component';

const ACCOUNT_ID = '7c9e6679-7425-40de-944b-e07fc1f90ae7';
const CONTACT_ID = 'c0c0c0c0-c0c0-40c0-80c0-c0c0c0c0c0d1';
const USER_ID = 'b1a5e0c3-0003-4c0a-9a11-0000000000a3';

describe('CaseDetailComponent', () => {
  let component: CaseDetailComponent;
  let fixture: ComponentFixture<CaseDetailComponent>;
  let server: CaseServerStub;
  let kase: any;
  const params = new BehaviorSubject(convertToParamMap({}));

  const text = () => (fixture.nativeElement as HTMLElement).textContent || '';

  beforeEach(async () => {
    server = new CaseServerStub();
    await TestBed.configureTestingModule({
      imports: [CaseDetailComponent],
      providers: [
        { provide: HttpClient, useValue: server.http }, provideNoopAnimations(), provideRouter([]),
        { provide: ActivatedRoute, useValue: { paramMap: params } },
      ],
    }).compileComponents();
    spyOn(TestBed.inject(CrmUsersService), 'users').and.returnValue(of([{ id: USER_ID, name: 'Mona Adel', email: '' }] as any));
    rememberUserNames([{ id: USER_ID, name: 'Mona Adel' }]);

    server.seed('Contacts', { id: CONTACT_ID, firstName: 'Omar', lastName: 'Saleh', email: 'omar@veynor.example', accountId: ACCOUNT_ID });
    kase = server.seedCase({
      subject: 'Printer jam', description: 'Tray 2 keeps jamming', priority: 'High',
      accountId: ACCOUNT_ID, accountDescription: 'Veynor', contactId: CONTACT_ID, contactFirstName: 'Omar', contactLastName: 'Saleh',
    });
  });

  const open = (id = kase.id) => {
    params.next(convertToParamMap({ id }));
    fixture = TestBed.createComponent(CaseDetailComponent);
    component = fixture.componentInstance;
    fixture.detectChanges();
  };

  it('reads the case from the server and shows it numbered CS- and its id', () => {
    open();
    expect(server.calls.some(c => c.method === 'GET' && c.entity === 'Cases' && c.suffix === kase.id)).toBeTrue();
    expect(component.record?.caseNumber).toBe(caseNumberOf(kase.id));
    expect(text()).toContain(caseNumberOf(kase.id));
    expect(component.contactLinkId).toBe(CONTACT_ID);
    expect(component.contactLabel).toBe('Omar Saleh');
    expect(component.accountLinkId).toBe(ACCOUNT_ID);
  });

  it('says why the case could not be read, and reads it again on Try again', () => {
    server.failingReads.add('Cases');
    open();
    expect(component.record).toBeNull();
    expect(fixture.nativeElement.querySelector('[data-test="case-error"]')).not.toBeNull();
    expect(text()).toContain('Cases cannot be read.');

    server.failingReads.delete('Cases');
    component.load();
    fixture.detectChanges();
    expect(component.record?.subject).toBe('Printer jam');
    expect(fixture.nativeElement.querySelector('[data-test="case-error"]')).toBeNull();
  });

  it('says the case is not there when the server has none', () => {
    open('00000000-0000-4000-8000-0000000fffff');
    expect(component.loaded).toBeTrue();
    expect(component.record).toBeNull();
    expect(text()).toContain('could not be found');
  });

  it('saves an edit on the server and shows its answer; Cancel drops the edit', () => {
    open();
    component.startEdit();
    component.form.subject = 'Changed';
    component.cancelEdit();
    expect(component.record!.subject).toBe('Printer jam');
    expect(server.writes()).toEqual([]);

    component.startEdit();
    component.form.subject = 'Printer jam, tray 2';
    component.saveEdit();
    expect(component.editing).toBeFalse();
    expect(server.row('Cases', kase.id).subject).toBe('Printer jam, tray 2');
    expect(component.record!.subject).toBe('Printer jam, tray 2');
  });

  it("keeps the edit open with the server's reason when it refuses", () => {
    open();
    const toast = spyOn((component as any).messageService, 'add');
    server.refusals['PUT Cases'] = 'The subject is too long.';
    component.startEdit();
    component.form.subject = 'Too long';
    component.saveEdit();
    expect(component.editing).toBeTrue();
    expect(component.record!.subject).toBe('Printer jam');
    expect(toast).toHaveBeenCalledWith(jasmine.objectContaining({ severity: 'error', detail: 'The subject is too long.' }));
  });

  it('closes the case on the server, from Close Case or the status path', () => {
    open();
    component.closeCase();
    expect(server.row('Cases', kase.id).status).toBe('Closed');
    expect(component.record!.status).toBe('Closed');

    component.selectStatus('Working');
    expect(server.row('Cases', kase.id).status).toBe('Working');
  });

  it("changes the owner on the server, sending the user's id", () => {
    open();
    component.openChangeOwner();
    component.newOwnerId = USER_ID;
    component.confirmChangeOwner();
    expect(server.row('Cases', kase.id).ownerId).toBe(USER_ID);
    expect(component.ownerName).toBe('Mona Adel');
    expect(component.showChangeOwner).toBeFalse();
  });

  it('logs a call on the server for whoever it is assigned to, and reads the activity back', () => {
    open();
    component.onActivitySave({
      kind: 'call', subject: 'Called back', parentId: null, comments: 'All good', when: new Date(), callResult: null,
      durationMinutes: null, followUp: null, assignedTo: USER_ID, whoId: CONTACT_ID, related: null,
    });
    const post = server.writes().find(w => w.entity === 'Tasks')!;
    expect(post.body).toEqual(jasmine.objectContaining({ caseId: kase.id, assignedTo: USER_ID, status: 'Completed' }));
    expect(component.feedEntries[0]).toEqual(jasmine.objectContaining({ type: 'Call', subject: 'Called back', assignedToId: USER_ID }));
    expect(component.feedByLine(component.feedEntries[0])).toBe('Assigned to Mona Adel');
  });

  it('offers no email on a case: the server keeps no case on an email', () => {
    open();
    const buttons = Array.from(fixture.nativeElement.querySelectorAll('.case-detail__quick-actions button') as NodeListOf<HTMLElement>)
      .map(b => b.textContent!.trim());
    expect(buttons).toEqual(['Log a Call', 'New Task']);
  });

  it('attaches a suggested article on the server, and opening one sends nothing', () => {
    const article = server.seedArticle({ title: 'Clearing a printer jam', summary: 'Open tray 2' });
    open();
    expect(component.suggestedArticles.map(a => a.id)).toEqual([article.id]);

    const writes = server.writes().length;
    component.toggleArticle(article.id);
    expect(server.writes().length).toBe(writes);

    component.attachArticle(component.suggestedArticles[0]);
    expect(server.table('CaseArticles')).toEqual([jasmine.objectContaining({ caseId: kase.id, knowledgeArticleId: article.id })]);
    expect(component.attachedArticles.map(a => a.article?.title)).toEqual(['Clearing a printer jam']);
    expect(component.suggestedArticles).toEqual([]);
  });

  it('shows why the articles could not be read, apart from the case', () => {
    server.failingReads.add('CaseArticles');
    open();
    expect(component.record).not.toBeNull();
    expect(fixture.nativeElement.querySelector('[data-test="articles-error"]')).not.toBeNull();
  });

  it('escalates on the server, then shows the case as the server moved it, to Escalated', () => {
    open();
    component.openEscalation();
    component.escalateTo = 'Support Manager';
    component.escalationReason = 'Waiting 3 days';
    component.confirmEscalation();
    expect(server.table('CaseEscalations').length).toBe(1);
    expect(component.record!.status).toBe('Escalated');
    expect(component.escalations.map(e => e.escalatedTo)).toEqual(['Support Manager']);
  });

  describe('the header', () => {
    const labels = (items: any[]) => items.map(i => i.separator ? '—' : i.label);

    it('keeps Edit and Close Case as buttons, and the rest in one ▾ in the standard order', () => {
      open();
      const buttons = Array.from(fixture.nativeElement.querySelectorAll('.case-detail__actions button') as NodeListOf<HTMLElement>)
        .map(b => b.textContent!.trim()).filter(Boolean);
      expect(buttons).toEqual(['Back to Cases', 'Edit', 'Close Case']);
      expect(fixture.nativeElement.querySelector('[data-test="record-more"]')).not.toBeNull();
      expect(labels(component.moreActions)).toEqual(['Change Owner', 'Change Status', '—', 'Escalate', '—', 'Delete']);
    });

    it('changes the status from the ▾ on the server, and shows it once saved', () => {
      open();
      component.applyStatusFromDialog(component.record!.id, 'Working').subscribe();
      expect(component.record!.status).toBe('Working');
      expect(server.row('Cases', kase.id).status).toBe('Working');
    });

    it('closes Change Status on a closed case, with the reason', () => {
      open();
      component.record = { ...component.record!, status: 'Closed' };
      const status = component.moreActions.find(i => i.label === 'Change Status')!;
      expect(status.disabled).toBeTrue();
      expect(status.title).toBe('Reopen the case to change its status.');
    });
  });
});
