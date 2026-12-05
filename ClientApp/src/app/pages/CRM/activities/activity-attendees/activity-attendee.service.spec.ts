import { TestBed } from '@angular/core/testing';
import { HttpClientTestingModule, HttpTestingController } from '@angular/common/http/testing';

import { ActivityAttendee, ActivityAttendeeService } from './activity-attendee.service';

describe('ActivityAttendeeService', () => {
  let service: ActivityAttendeeService;
  let http: HttpTestingController;
  const ACTIVITY = '00000000-0000-4000-8000-0000000000a9';

  beforeEach(() => {
    TestBed.configureTestingModule({ imports: [HttpClientTestingModule] });
    service = TestBed.inject(ActivityAttendeeService);
    http = TestBed.inject(HttpTestingController);
  });

  afterEach(() => http.verify());

  it('names leads and contacts from what the server sends with each attendee', () => {
    let list: ActivityAttendee[] | null = null;
    service.forActivity(ACTIVITY).subscribe(l => list = l);
    http.expectOne(r => r.url.endsWith('ActivityLeadAttendees/v1/all')).flush({
      status: 200, data: { items: [{ id: 'l1', leadId: 'lead-1', leadFirstName: 'Omar', leadLastName: 'Said', leadCompany: 'Acme' }] },
    });
    http.expectOne(r => r.url.endsWith('ActivityContactAttendees/v1/all')).flush({
      status: 200, data: { items: [
        { id: 'c1', contactId: 'contact-1', contactFullName: 'Sara Ali', contactTitle: 'CFO' },
        { id: 'c2', contactId: 'contact-2' },
      ] },
    });
    expect(list!.map(a => [a.name, a.detail])).toEqual([['Omar Said', 'Acme'], ['Sara Ali', 'CFO'], ['Contact', '']]);
  });
});
