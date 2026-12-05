import { ComponentFixture, TestBed } from '@angular/core/testing';
import { provideNoopAnimations } from '@angular/platform-browser/animations';
import { Subject, of, throwError } from 'rxjs';

import { AdminQueue, AssignmentRuleRow, AssignmentRuleService, QueueAdminService } from '../queue-admin.service';
import { QueueAdminComponent } from './queue-admin.component';

describe('QueueAdminComponent', () => {
  let fixture: ComponentFixture<QueueAdminComponent>;
  let component: QueueAdminComponent;
  let service: jasmine.SpyObj<QueueAdminService>;
  let queues: Subject<AdminQueue[]>;
  let rules: jasmine.SpyObj<AssignmentRuleService>;

  const queue = (over: Partial<AdminQueue> = {}): AdminQueue => ({
    id: 'q1', name: 'Support', description: '', isActive: true, supportedObjects: ['case'], members: [], ...over,
  });

  beforeEach(() => {
    queues = new Subject();
    service = jasmine.createSpyObj<QueueAdminService>('QueueAdminService', ['list', 'users', 'update', 'delete', 'addMember', 'removeMember', 'create']);
    service.list.and.callFake(() => queues);
    service.users.and.returnValue(of([{ id: 'u1', name: 'Mona Adel' }]));
    rules = jasmine.createSpyObj<AssignmentRuleService>('AssignmentRuleService', ['list']);
    rules.list.and.returnValue(of([]));
    TestBed.configureTestingModule({
      imports: [QueueAdminComponent],
      providers: [provideNoopAnimations(), { provide: QueueAdminService, useValue: service }, { provide: AssignmentRuleService, useValue: rules }],
    });
    fixture = TestBed.createComponent(QueueAdminComponent);
    component = fixture.componentInstance;
    fixture.detectChanges();
  });

  const shown = (test: string) => fixture.nativeElement.querySelector(`[data-test="${test}"]`);

  describe('the assignment rules', () => {
    let answer: Subject<AssignmentRuleRow[] | null>;
    const newRule = () => (Array.from(fixture.nativeElement.querySelectorAll('button')) as HTMLButtonElement[])
      .find(b => b.getAttribute('label') === 'New Rule')!;

    beforeEach(() => {
      answer = new Subject();
      rules.list.and.returnValue(answer);
      fixture = TestBed.createComponent(QueueAdminComponent);
      component = fixture.componentInstance;
      fixture.detectChanges();
      queues.next([queue({ supportedObjects: ['lead'] })]);
      queues.complete();
      fixture.detectChanges();
    });

    it('says they are loading while they are read, claims nothing about the gateway, and keeps New Rule closed', () => {
      expect(shown('rules-loading').textContent).toContain('Loading the assignment rules...');
      expect(shown('rules-unreachable')).toBeNull();
      expect(newRule().disabled).toBeTrue();

      answer.next([]);
      answer.complete();
      fixture.detectChanges();
      expect(shown('rules-loading')).toBeNull();
      expect(fixture.nativeElement.textContent).toContain('No rule yet.');
      expect(newRule().disabled).toBeFalse();
    });

    it("shows the server's reason when the read fails, with New Rule closed", () => {
      answer.error(new Error('The rules are down.'));
      fixture.detectChanges();
      expect(shown('rules-loading')).toBeNull();
      expect(shown('rules-unreachable')).toBeNull();
      expect(fixture.nativeElement.textContent).toContain('The rules are down.');
      expect(newRule().disabled).toBeTrue();
    });

    it('says the gateway cannot reach them only once it has answered so', () => {
      answer.next(null);
      answer.complete();
      fixture.detectChanges();
      expect(shown('rules-loading')).toBeNull();
      expect(shown('rules-unreachable').textContent).toContain('which this gateway cannot reach yet');
      expect(newRule().disabled).toBeTrue();
    });
  });

  it('shows a loader while the queues are read from the server, then the queues', () => {
    expect(shown('queues-loading')).not.toBeNull();
    queues.next([queue()]);
    queues.complete();
    fixture.detectChanges();
    expect(shown('queues-loading')).toBeNull();
    expect(fixture.nativeElement.textContent).toContain('Support');
  });

  it('says why the queues could not be read, and reads them again on Try again', () => {
    queues.error(new Error('500: Queues are down.'));
    fixture.detectChanges();
    expect(shown('queues-error').textContent).toContain('Queues are down.');

    service.list.and.returnValue(of([queue()]));
    component.load();
    fixture.detectChanges();
    expect(shown('queues-error')).toBeNull();
    expect(component.queues!.length).toBe(1);
  });

  it('waits for the server before another change, and says why it refused one', () => {
    queues.next([queue()]);
    queues.complete();
    const answer = new Subject<AdminQueue>();
    service.update.and.returnValue(answer);
    component.setActive(component.queues![0], false);
    expect(component.busyQueueId).toBe('q1');
    component.setActive(component.queues![0], false);
    expect(service.update).toHaveBeenCalledTimes(1);

    answer.error(new Error('This queue still owns leads.'));
    expect(component.busyQueueId).toBeNull();

    service.removeMember.and.returnValue(throwError(() => new Error('Not a member.')));
    const toast = spyOn((component as any).messageService, 'add');
    component.removeMember(component.queues![0], 'm1', 'u1');
    expect(toast).toHaveBeenCalledWith(jasmine.objectContaining({ severity: 'error', detail: 'Not a member.' }));
  });
});
