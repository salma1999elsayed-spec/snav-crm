import { ComponentFixture, TestBed, waitForAsync } from '@angular/core/testing';
import { provideHttpClient } from '@angular/common/http';
import { provideHttpClientTesting } from '@angular/common/http/testing';
import { provideNoopAnimations } from '@angular/platform-browser/animations';
import { Router, provideRouter } from '@angular/router';
import { ConfirmationService, MessageService } from 'primeng/api';
import { of, throwError } from 'rxjs';
import { provideAllPermissions } from '../permission/permission.testing';
import { ActivitiesModule } from './activities.modules';
import { CrmPageApi } from '../shared/server-paging';

import { ActivitiesComponent, isCallType } from './activities.component';

describe('ActivitiesComponent', () => {
  let component: ActivitiesComponent;
  let fixture: ComponentFixture<ActivitiesComponent>;
  // The tests grant every permission.

  beforeEach(waitForAsync(() => {
    TestBed.configureTestingModule({
      // Declared by ActivitiesModule, so the test compiles it with that module's real imports.
      imports: [ActivitiesModule],
      providers: [
        provideHttpClient(),
        provideHttpClientTesting(),
        provideNoopAnimations(),
        provideRouter([]),
        MessageService,
        ConfirmationService,
        provideAllPermissions(),
      ],
    }).compileComponents();
  }));

  beforeEach(() => {
    fixture = TestBed.createComponent(ActivitiesComponent);
    component = fixture.componentInstance;
    fixture.detectChanges();
  });

  it('should create', () => {
    expect(component).toBeTruthy();
  });

  it('Go to Login opens the shell\'s sign-in page', () => {
    const navigate = spyOn(TestBed.inject(Router), 'navigate').and.resolveTo(true);
    component.goToLogin();
    expect(navigate).toHaveBeenCalledOnceWith(['/login']);
  });

  describe('Log a Call', () => {
    it('logs the call as Completed, dated now, and lists it as Completed at once', () => {
      const create = spyOn(component.dataService, 'createTask').and.returnValue(of('a1a1a1a1-a1a1-41a1-81a1-a1a1a1a1a1a1'));
      spyOn(component, 'loadActivities');
      component.openLogCallDialog();
      component.newCall.subject = 'Follow-up with ODS';
      component.newCall.comments = 'Interested';
      const before = Date.now();

      component.saveNewCall();

      const sent = create.calls.mostRecent().args[0];
      expect(sent.status).toBe('Completed');
      expect(sent.callDisposition).toBe('Interested');
      expect(sent.deliveryDate!.getTime()).toBeGreaterThanOrEqual(before);
      const row = component.rows.find(r => r.id === 'a1a1a1a1-a1a1-41a1-81a1-a1a1a1a1a1a1');
      expect(row.activityType).toBe('Call');
      expect(component.isCompleted(row)).toBeTrue();
      component.setFilter('completed');
      expect(component.filteredRows.some(r => r.id === row.id)).toBeTrue();
    });

    it('says what the server refused, not [object Object]', () => {
      const messages = TestBed.inject(MessageService);
      const add = spyOn(messages, 'add');
      spyOn(component.dataService, 'createTask').and.returnValue(throwError(() => ({ error: { title: 'Description must not be empty.' } })));
      component.openLogCallDialog();
      component.saveNewCall();
      expect(add.calls.mostRecent().args[0].detail).toBe('Description must not be empty.');
    });
  });

  describe('order', () => {
    it('shows the page of meetings, tasks and calls the server merged and sorted (Tasks/GetActivityPage)', () => {
      const action = spyOn(TestBed.inject(CrmPageApi), 'action').and.returnValue(of({ items: [
        { id: 't-undated', kind: 'task', subject: 'Undated call' },
        { id: 'm-new', kind: 'activity', subject: 'New meeting', activityType: 'Meeting', createdAt: '2026-10-14T09:00:00Z', accountName: 'Veynor' },
        { id: 't-mid', kind: 'task', subject: 'Task', createdAt: '2026-10-10T09:00:00Z' },
      ], total: 30 }));
      component.tableRows = 25;
      component.tableFirst = 25;

      component.loadActivities();

      expect(action.calls.mostRecent().args.slice(0, 4)).toEqual(['Tasks', 'GetActivityPage', 2, 25]);
      expect(component.rows.map(r => r.id)).toEqual(['t-undated', 'm-new', 't-mid']);
      expect(component.rows[1]).toEqual(jasmine.objectContaining({ activityType: 'Meeting', account: 'Veynor' }));
      expect(component.totalRecords).toBe(30);
    });
  });

  describe('New Task and New Event', () => {
    it('plans a call as an open task', () => {
      const create = spyOn(component.dataService, 'createTask').and.returnValue(of('b1b1b1b1-b1b1-41b1-81b1-b1b1b1b1b1b1'));
      spyOn(component, 'loadActivities');
      component.openNewTaskDialog();
      component.newTask.subject = 'Call ODS back';
      component.newTask.kind = 'call';
      component.saveNewTask();
      expect(create.calls.mostRecent().args[0]).toEqual(jasmine.objectContaining({ status: 'Not Started', callDisposition: 'Scheduled' }));
    });

    it('offers events no call type: a call is logged, or planned as a task', () => {
      component.typeOptions = [{ label: 'Meeting', value: 'm' }, { label: 'Phone Call', value: 'p' }, { label: 'Event', value: 'e' }];
      expect(component.eventTypeOptions.map((o: any) => o.label)).toEqual(['Meeting', 'Event']);
      expect(isCallType('Outbound Call')).toBeTrue();
      expect(isCallType('Recall Review')).toBeFalse();
    });
  });
});
