import { NgZone } from '@angular/core';
import { fakeAsync, tick } from '@angular/core/testing';

import { CrmRecordChange, CrmRecordChangesService, touches } from './crm-record-changes.service';

describe('CrmRecordChangesService', () => {
  const CONTACT = '00000000-0000-4000-8000-0000000000c1';
  const zone = { run: (fn: () => void) => fn() } as unknown as NgZone;
  let service: CrmRecordChangesService;

  beforeEach(() => { service = new CrmRecordChangesService(zone); });
  afterEach(() => service.ngOnDestroy());

  it('tells the pages watching an entity once for a burst of changes, and not the others', fakeAsync(() => {
    const contacts: CrmRecordChange[][] = [];
    const leads: CrmRecordChange[][] = [];
    service.watch(['Contacts', 'Accounts']).subscribe(b => contacts.push(b));
    service.watch(['Leads']).subscribe(b => leads.push(b));

    service.notify('Contacts', CONTACT, 'update');
    service.notify('Accounts', 'a1', 'update');
    tick(100);
    service.notify('Contacts', 'c2', 'update');
    tick(300);

    expect(contacts.length).toBe(1);
    expect(contacts[0].map(c => c.id)).toEqual([CONTACT, 'a1', 'c2']);
    expect(leads).toEqual([]);
  }));

  it('knows whether a burst touches a record, whatever the case of its id', () => {
    const burst: CrmRecordChange[] = [{ entity: 'Contacts', id: CONTACT.toUpperCase(), kind: 'update' }];
    expect(touches(burst, 'Contacts', CONTACT)).toBeTrue();
    expect(touches(burst, 'Contacts', 'someone-else')).toBeFalse();
    expect(touches(burst, 'Accounts', CONTACT)).toBeFalse();
    expect(touches(burst, 'Contacts', null)).toBeFalse();
  });

  it('hears a change made in another tab of this browser', async () => {
    const heard: CrmRecordChange[] = [];
    service.changes$.subscribe(c => heard.push(c));
    const otherTab = new CrmRecordChangesService(zone);
    otherTab.notify('Contacts', CONTACT, 'update');
    for (let i = 0; i < 50 && !heard.length; i++) { await new Promise(r => setTimeout(r, 10)); }
    otherTab.ngOnDestroy();
    expect(heard).toEqual([{ entity: 'Contacts', id: CONTACT, kind: 'update', fromOtherTab: true }]);
  });
});
