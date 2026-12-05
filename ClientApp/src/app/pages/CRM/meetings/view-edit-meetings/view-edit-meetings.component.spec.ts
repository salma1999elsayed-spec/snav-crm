import { ComponentFixture, TestBed } from '@angular/core/testing';
import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { provideNoopAnimations } from '@angular/platform-browser/animations';
import { ActivatedRoute, provideRouter } from '@angular/router';
import { ConfirmationService, MessageService } from 'primeng/api';
import { of } from 'rxjs';
import { provideAllPermissions } from '../../permission/permission.testing';

import { MeetingsModule } from '../meetings.modules';
import { ViewEditMeetingsComponent } from './view-edit-meetings.component';

describe('ViewEditMeetingsComponent', () => {
  const ID = 'a1a1a1a1-a1a1-41a1-81a1-a1a1a1a1a1a1';
  const CONTACT = 'c1c1c1c1-c1c1-41c1-81c1-c1c1c1c1c1c1';
  let fixture: ComponentFixture<ViewEditMeetingsComponent>;
  let component: ViewEditMeetingsComponent;
  let http: HttpTestingController;
  // The tests grant every permission.

  beforeEach(async () => {
    await TestBed.configureTestingModule({
      // Declared by MeetingsModule, so the test compiles it with that module's real imports.
      imports: [MeetingsModule],
      providers: [
        provideHttpClient(), provideHttpClientTesting(), provideNoopAnimations(), provideRouter([]),
        MessageService, ConfirmationService,
        provideAllPermissions(),
        { provide: ActivatedRoute, useValue: { params: of({ id: ID }), snapshot: { url: [{ path: 'edit' }] } } },
      ],
    }).compileComponents();
    http = TestBed.inject(HttpTestingController);
  });

  const open = (from: string, to: string) => {
    fixture = TestBed.createComponent(ViewEditMeetingsComponent);
    component = fixture.componentInstance;
    fixture.detectChanges();
    http.expectOne(r => r.method === 'GET' && r.url.endsWith(`Meetings/v1/${ID}`))
      .flush({ status: 200, data: { id: ID, title: 'Review', description: 'Quarterly', contactId: CONTACT, from, to, meetingUrl: '' } });
    fixture.detectChanges();
  };

  /** What Save puts on the wire, Dates written out as the HTTP client writes them. */
  const saved = () => {
    component.onSave();
    const req = http.expectOne(r => r.method === 'PUT' && r.url.endsWith('Meetings/v1/'));
    return JSON.parse(req.request.serializeBody() as string);
  };

  // Every expected value below is a UTC instant, so these hold in whatever zone the tests run.
  it('sends back the same instants when a meeting is opened and saved with no change', () => {
    open('11/19/2026 21:00:00', '11/20/2026 21:00:00');
    expect(component.form.value.from.getTime()).toBe(Date.UTC(2026, 10, 19, 21));
    expect(component.form.value.to.getTime()).toBe(Date.UTC(2026, 10, 20, 21));

    const body = saved();
    expect(body.from).toBe('2026-11-19T21:00:00.000Z');
    expect(body.to).toBe('2026-11-20T21:00:00.000Z');
  });

  it('reads the server\'s 12-hour text and an ISO time the same way', () => {
    open('11/19/2026 9:00:00 PM', '2026-11-20T21:00:00');
    const body = saved();
    expect(body.from).toBe('2026-11-19T21:00:00.000Z');
    expect(body.to).toBe('2026-11-20T21:00:00.000Z');
  });

  it('leaves a date the server does not have empty, and the form unsaved', () => {
    open('', '');
    expect(component.form.value.from).toBe('');
    component.onSave();
    http.expectNone(r => r.method === 'PUT');
  });
});
