import { TestBed } from '@angular/core/testing';
import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { provideNoopAnimations } from '@angular/platform-browser/animations';
import { ActivatedRoute, provideRouter } from '@angular/router';
import { ConfirmationService, MessageService } from 'primeng/api';
import { of } from 'rxjs';
import { provideAllPermissions } from '../../permission/permission.testing';
import { ActivitiesModule } from '../activities.modules';
import { ViewEditActivitiesComponent } from './view-edit-activities.component';

describe('ViewEditActivitiesComponent without a server record', () => {

  function open(id: string) {
    TestBed.configureTestingModule({
      imports: [ActivitiesModule],
      providers: [
        provideHttpClient(), provideHttpClientTesting(), provideNoopAnimations(), provideRouter([]),
        MessageService, ConfirmationService,
        provideAllPermissions(),
        { provide: ActivatedRoute, useValue: { params: of({ id }), snapshot: { url: [{ path: 'detail' }] } } },
      ],
    });
    const fixture = TestBed.createComponent(ViewEditActivitiesComponent);
    fixture.detectChanges();
    return { fixture, component: fixture.componentInstance, http: TestBed.inject(HttpTestingController) };
  }

  it('says an activity that never reached the server has no full record, without asking the server for it', () => {
    // An id that is not a server id: an old link to an activity a lead page logged before the server had it.
    const { fixture, component, http } = open('17917403601370.15640913582354277');

    expect(component.missingReason).toContain('never reached the server');
    expect(http.match(r => r.method === 'GET' && r.url.includes('Activitys')).length).toBe(0);
    expect(fixture.nativeElement.textContent).toContain('No full record for this activity');
    // Nothing to edit or save: there is nothing the server would take.
    component.startEdit();
    expect(component.mode).toBe('view');
    component.onSave();
    expect(http.match(r => r.method === 'PUT').length).toBe(0);
  });

  describe('the account it is on', () => {
    const ID = 'a1a1a1a1-a1a1-41a1-81a1-a1a1a1a1a1a1';
    const ACCOUNT = 'b2b2b2b2-b2b2-42b2-82b2-b2b2b2b2b2b2';
    const activity = (http: HttpTestingController, record: any) =>
      http.expectOne(r => r.method === 'GET' && r.url.includes('Activitys')).flush({ status: 200, data: { id: ID, ...record } });
    const account = (r: { method: string; url: string }) => r.method === 'GET' && r.url.endsWith(`Accounts/v1/${ACCOUNT}`);

    it('reads its name by its id, and never the whole table of accounts', () => {
      const { component, http } = open(ID);
      activity(http, { accountId: ACCOUNT });
      http.expectOne(account).flush({ status: 200, data: { id: ACCOUNT, name: 'Veynor' } });

      expect(component.accountLabel).toBe('Veynor');
      expect(http.match(r => r.url.includes('Accounts/v1/all') || r.url.includes('Accounts/v1/page')).length).toBe(0);
    });

    it('reads nothing when the server sent the name', () => {
      const { component, http } = open(ID);
      activity(http, { accountId: ACCOUNT, account: 'Veynor' });
      http.expectNone(account);
      expect(component.accountLabel).toBe('Veynor');
    });

    it('says why when the name could not be read', () => {
      const { component, http } = open(ID);
      const toast = spyOn(TestBed.inject(MessageService), 'add');
      activity(http, { accountId: ACCOUNT });
      http.expectOne(account).flush({ title: 'Accounts are down.' }, { status: 500, statusText: 'Server Error' });

      expect(component.accountLabel).toBe('—');
      expect(toast).toHaveBeenCalledWith(jasmine.objectContaining({ severity: 'error', summary: 'Account not loaded', detail: 'Accounts are down.' }));
    });
  });

  it('says so when the server has no such activity', () => {
    const { component, http } = open('a1a1a1a1-a1a1-41a1-81a1-a1a1a1a1a1a1');
    http.expectOne(r => r.method === 'GET' && r.url.includes('Activitys')).flush({ status: 404, data: null, title: 'Not Found' });
    expect(component.missingReason).toContain('not found');
  });
});
