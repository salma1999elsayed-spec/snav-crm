import { ComponentFixture, TestBed } from '@angular/core/testing';
import { provideNoopAnimations } from '@angular/platform-browser/animations';
import { provideRouter } from '@angular/router';
import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { MessageService } from 'primeng/api';

import { CrmActivityTimelineComponent, CrmTimelineActivity } from './crm-activity-timeline.component';
import { ActivityChangesService } from '../activity-changes.service';

describe('Deleting an activity from a record timeline', () => {
  const TASK = 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa';
  const MEETING = 'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb';
  let fixture: ComponentFixture<CrmActivityTimelineComponent>;
  let component: CrmActivityTimelineComponent;
  let http: HttpTestingController;
  let messages: MessageService;
  const task: CrmTimelineActivity = { id: 'p1', kind: 'call', title: 'Discovery call', date: '2026-10-20T10:00:00Z', canDelete: true,
    routerLink: ['/crm/activities', 'tasks', TASK] };
  const meeting: CrmTimelineActivity = { id: 'p2', kind: 'meeting', title: 'Kick-off', date: '2026-10-21T10:00:00Z', canDelete: true,
    routerLink: ['/crm/activities', 'detail', MEETING] };

  beforeEach(async () => {
    await TestBed.configureTestingModule({
      imports: [CrmActivityTimelineComponent],
      providers: [provideNoopAnimations(), provideRouter([]), provideHttpClient(), provideHttpClientTesting(), MessageService],
    }).compileComponents();
    http = TestBed.inject(HttpTestingController);
    messages = TestBed.inject(MessageService);
    fixture = TestBed.createComponent(CrmActivityTimelineComponent);
    component = fixture.componentInstance;
    fixture.componentRef.setInput('past', [task, meeting]);
    fixture.detectChanges();
  });

  afterEach(() => http.verify());

  const shown = () => component.pastThreads.map(t => t.root.id);

  it('asks first, deletes the call as a Task on the server, hides it and has the pages read again', () => {
    const refresh = spyOn(TestBed.inject(ActivityChangesService), 'serverChanged');
    component.askDelete(task);
    expect(component.deleteOpen).toBeTrue();
    expect(component.deleteQuestion()).toBe('this Activity (Discovery call)');
    expect(shown()).toContain('p1');

    component.confirmDelete();
    const req = http.expectOne(r => r.method === 'DELETE' && r.url.endsWith('/Tasks/v1/' + TASK));
    req.flush({ status: 200, data: {} });

    expect(component.deleteOpen).toBeFalse();
    expect(shown()).toEqual(['p2']);
    expect(refresh).toHaveBeenCalled();
  });

  it('deletes a meeting as an Activity', () => {
    component.askDelete(meeting);
    component.confirmDelete();
    http.expectOne(r => r.method === 'DELETE' && r.url.endsWith('/Activitys/v1/' + MEETING)).flush({ status: 200, data: {} });
    expect(shown()).toEqual(['p1']);
  });

  it('keeps it and shows why when the server refuses (as HTTP 200 with the reason)', () => {
    const toast = spyOn(messages, 'add');
    component.askDelete(task);
    component.confirmDelete();
    http.expectOne(() => true).flush({ status: 403, data: null, title: 'You may not delete this task.' });

    expect(component.deleteOpen).withContext('the dialog stays open').toBeTrue();
    expect(shown()).toContain('p1');
    expect(toast).toHaveBeenCalledWith(jasmine.objectContaining({ severity: 'error' }));
  });

  it('offers Delete only on a server activity the user may change, on a record that is not read-only', () => {
    expect(component.canDelete(task)).toBeTrue();
    expect(component.canDelete({ ...task, canDelete: false })).toBeFalse();
    expect(component.canDelete({ ...task, routerLink: null, id: 'local-1' })).toBeFalse();
    expect(component.canDelete({ ...task, kind: 'email' })).toBeFalse();
    fixture.componentRef.setInput('readOnly', true);
    expect(component.canDelete(task)).toBeFalse();
  });
});
