import { TestBed } from '@angular/core/testing';
import { HttpClientTestingModule, HttpTestingController } from '@angular/common/http/testing';

import { CrmUser, CrmUsersService } from './crm-users.service';
import { userDisplayName } from './user-display.util';
import { setAccessTokenForTesting } from '../../../core/auth/auth-session.store';

describe('CrmUsersService (the workspace users directory)', () => {
  const ME = '11111111-1111-1111-1111-111111111111';
  const MARY = '22222222-2222-2222-2222-222222222222';
  const GONE = '33333333-3333-3333-3333-333333333333';
  const token = `x.${btoa(JSON.stringify({ sub: ME, name: 'Salma' }))}.y`;
  let service: CrmUsersService;
  let http: HttpTestingController;

  beforeEach(() => {
    setAccessTokenForTesting(token);
    TestBed.configureTestingModule({ imports: [HttpClientTestingModule] });
    service = TestBed.inject(CrmUsersService);
    http = TestBed.inject(HttpTestingController);
  });
  afterEach(() => { http.verify(); setAccessTokenForTesting(null); });

  it('lists the workspace users who can sign in (Users/v1/all), by name, with the signed-in user', () => {
    let users: CrmUser[] = [];
    service.users().subscribe(u => users = u);
    http.expectOne(r => r.method === 'POST' && r.url.endsWith('/CRM/Users/v1/all')).flush({ items: [
      { id: MARY, userId: MARY, name: 'Mary Adel', email: 'mary@veynor.example', isActive: true },
      { id: GONE, userId: GONE, name: 'Locked Out', isActive: false },
      { id: MARY, userId: MARY, name: 'Mary Again', isActive: true },
    ] });

    expect(users.map(u => [u.id, u.name])).toEqual([[MARY, 'Mary Adel'], [ME, 'Salma']]);
    expect(users[0].email).toBe('mary@veynor.example');
    expect(userDisplayName(MARY)).toBe('Mary Adel');

    service.users().subscribe();
    http.expectNone(() => true);
  });

  it('is not shown twice when the signed-in user is in the directory', () => {
    let users: CrmUser[] = [];
    service.users().subscribe(u => users = u);
    http.expectOne(() => true).flush({ items: [{ id: ME, name: 'Salma Elsayed', isActive: true }] });
    expect(users.map(u => [u.id, u.name])).toEqual([[ME, 'Salma Elsayed']]);
  });

  it('still offers the signed-in user when the directory cannot be read', () => {
    let users: CrmUser[] = [];
    service.users().subscribe(u => users = u);
    http.expectOne(() => true).flush('forbidden', { status: 403, statusText: 'Forbidden' });
    expect(users).toEqual([{ id: ME, name: 'Salma' }]);
  });

  it('keeps no failed read: the next caller asks again, and a read that works is kept', () => {
    service.users().subscribe();
    http.expectOne(() => true).flush('bad', { status: 500, statusText: 'Server Error' });

    let users: CrmUser[] = [];
    service.users().subscribe(u => users = u);
    http.expectOne(() => true).flush({ items: [{ id: MARY, name: 'Mary Adel', isActive: true }] });
    expect(users.map(u => u.id)).toEqual([MARY, ME]);

    service.users().subscribe();
    http.expectNone(() => true);
  });

  it('asks once for the callers of one page, however the read ends', () => {
    const lists: CrmUser[][] = [];
    service.users().subscribe(u => lists.push(u));
    service.users().subscribe(u => lists.push(u));
    http.expectOne(() => true).flush('bad', { status: 400, statusText: 'Bad Request' });
    expect(lists).toEqual([[{ id: ME, name: 'Salma' }], [{ id: ME, name: 'Salma' }]]);
  });
});
