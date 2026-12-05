import { TestBed } from '@angular/core/testing';
import { HttpClientTestingModule, HttpTestingController } from '@angular/common/http/testing';

import { CrmNotification, NotificationService, notificationLink } from './notification.service';

describe('NotificationService', () => {
  let service: NotificationService;
  let http: HttpTestingController;
  let unread = -1;

  beforeEach(() => {
    TestBed.configureTestingModule({ imports: [HttpClientTestingModule] });
    service = TestBed.inject(NotificationService);
    http = TestBed.inject(HttpTestingController);
    service.unreadCount$.subscribe(c => unread = c);
  });

  afterEach(() => http.verify());

  it('reads the unread count and the list for the signed-in user', () => {
    service.refreshUnreadCount();
    const count = http.expectOne(r => r.method === 'POST' && r.url.endsWith('Notifications/v1/GetUnreadNotificationCount'));
    expect(count.request.body).toEqual({ userId: '' });
    count.flush({ status: 200, data: { count: 3 } });
    expect(unread).toBe(3);

    let list: CrmNotification[] = [];
    service.list(true).subscribe(l => list = l);
    const req = http.expectOne(r => r.url.endsWith('Notifications/v1/GetAll'));
    expect(req.request.body).toEqual({ userId: '', unreadOnly: true });
    req.flush({ status: 200, data: { items: [{
      id: 'n1', title: 'Case Escalated', body: 'Case "Login" has been escalated', targetEntityName: 'Case',
      targetEntityId: 'c1', isRead: false, createdAt: '2026-10-11T09:00:00Z',
    }] } });
    expect(list.map(n => [n.id, n.title, n.targetEntityName, n.isRead, n.createdAt]))
      .toEqual([['n1', 'Case Escalated', 'Case', false, '2026-10-11T09:00:00.000Z']]);
  });

  it('marks a notification read once, lowering the count straight away', () => {
    service.refreshUnreadCount();
    http.expectOne(r => r.url.endsWith('GetUnreadNotificationCount')).flush({ status: 200, data: { count: 2 } });
    const n = { id: 'n1', isRead: false } as CrmNotification;

    service.markRead(n);
    expect(unread).toBe(1);
    expect(n.isRead).toBeTrue();
    const req = http.expectOne(r => r.url.endsWith('Notifications/v1/MarkNotificationAsRead'));
    expect(req.request.body).toEqual({ id: 'n1' });
    req.flush({ status: 200 });

    service.markRead(n);
    http.expectNone(() => true);
  });

  it('stops asking for the session once the gateway has no Notifications route', () => {
    service.refreshUnreadCount();
    http.expectOne(() => true).flush('not found', { status: 404, statusText: 'Not Found' });
    service.refreshUnreadCount();
    http.expectNone(() => true);
  });

  it('keeps the last count when the server cannot answer', () => {
    service.refreshUnreadCount();
    http.expectOne(r => r.url.endsWith('GetUnreadNotificationCount')).flush({ status: 200, data: { count: 4 } });
    service.refreshUnreadCount();
    http.expectOne(r => r.url.endsWith('GetUnreadNotificationCount')).flush('', { status: 404, statusText: 'Not Found' });
    expect(unread).toBe(4);
  });

  it('links a notification to its record page', () => {
    expect(notificationLink({ targetEntityName: 'Lead', targetEntityId: 'l1' })).toEqual(['/crm/leads/detail', 'l1']);
    expect(notificationLink({ targetEntityName: 'Opportunity', targetEntityId: 'o1' })).toEqual(['/crm/leads/opportunity-detail', 'o1']);
    expect(notificationLink({ targetEntityName: 'Case', targetEntityId: 'c1' })).toEqual(['/crm/leads/service/cases', 'c1']);
    expect(notificationLink({ targetEntityName: 'Invoice', targetEntityId: 'i1' })).toBeNull();
    expect(notificationLink({ targetEntityName: 'Lead', targetEntityId: '' })).toBeNull();
  });
});
