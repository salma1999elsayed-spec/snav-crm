import { ComponentFixture, TestBed, waitForAsync } from '@angular/core/testing';
import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { provideNoopAnimations } from '@angular/platform-browser/animations';
import { provideRouter } from '@angular/router';
import { ConfirmationService, MessageService } from 'primeng/api';
import { of } from 'rxjs';
import { provideAllPermissions } from '../permission/permission.testing';
import { InboxModule } from './inbox.modules';

import { InboxComponent } from './inbox.component';
import { InboxService } from './inbox.service';
import { describeGridPageEdits } from '../../../shared/custom-grid/grid-page.testing';

describeGridPageEdits({ name: 'InboxComponent', module: InboxModule, page: InboxComponent, service: InboxService });

describe('InboxComponent', () => {
  let component: InboxComponent;
  let fixture: ComponentFixture<InboxComponent>;
  // The tests grant every permission.

  beforeEach(waitForAsync(() => {
    TestBed.configureTestingModule({
      // Declared by InboxModule, so the test compiles it with that module's real imports.
      imports: [InboxModule],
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
    fixture = TestBed.createComponent(InboxComponent);
    component = fixture.componentInstance;
    fixture.detectChanges();
  });

  it('should create', () => {
    expect(component).toBeTruthy();
  });

  it('has its own toast and confirm dialog: without them its messages were silent and Delete did nothing', () => {
    expect(fixture.nativeElement.querySelector('p-toast')).withContext('toast').not.toBeNull();
    expect(fixture.nativeElement.querySelector('p-confirmdialog')).withContext('confirm dialog').not.toBeNull();
  });

  describe('Accept, Assign and Finish', () => {
    let http: HttpTestingController;
    let toast: jasmine.Spy;
    // As the page reads it: nulls on what the gateway refuses null on.
    const row = (over: Record<string, unknown> = {}) => ({
      id: 'm1', subject: 'Follow up', taskId: 't1', fromUserId: 'u0', toUserId: null, priority: 'High', task: { id: 't1' },
      isAccepted: false, acceptedBy: null, acceptDate: null, isFinished: false, finishedBy: null, finishDate: null, ...over,
    });
    const put = () => http.expectOne(r => r.method === 'PUT' && r.url.endsWith('Mails/v1/'));
    const refused = { title: 'ValidationException', errors: { Subject: ['Subject is required.'] } };
    const badRequest = { status: 400, statusText: 'Bad Request' };

    beforeEach(() => {
      http = TestBed.inject(HttpTestingController);
      toast = spyOn(TestBed.inject(MessageService), 'add');
    });

    it('accepts with the id the server reads', () => {
      const mail = row();
      component.acceptMail(mail);
      const req = http.expectOne(r => r.method === 'POST' && r.url.endsWith('Mails/v1/AcceptMail'));
      expect(req.request.body).toEqual({ id: 'm1' });
      req.flush({ status: 200, data: {} });
      expect(mail.isAccepted).toBeTrue();
    });

    it('finishes with what Update takes, and nothing empty', () => {
      const mail = row();
      component.finishMail(mail);
      const req = put();
      expect(req.request.body).toEqual({ id: 'm1', subject: 'Follow up', taskId: 't1', isFinished: true });
      req.flush({ status: 200, data: {} });
      expect(mail.isFinished).toBeTrue();
    });

    it('keeps who it is assigned to when finishing', () => {
      component.finishMail(row({ toUserId: 'u2' }));
      expect(put().request.body).toEqual({ id: 'm1', subject: 'Follow up', taskId: 't1', toUserId: 'u2', isFinished: true });
    });

    it('assigns with what Update takes, and nothing empty', () => {
      component.itemToAssign = row({ taskId: null });
      component.selectedAssignee = 'u2';
      component.confirmAssign();
      expect(put().request.body).toEqual({ id: 'm1', subject: 'Follow up', toUserId: 'u2', isFinished: false });
    });

    it("shows the server's reason, not its exception name, when any of them is refused", () => {
      const reason = jasmine.objectContaining({ severity: 'error', detail: 'Subject is required.' });
      component.acceptMail(row());
      http.expectOne(r => r.url.endsWith('Mails/v1/AcceptMail')).flush(refused, badRequest);
      expect(toast).toHaveBeenCalledWith(reason);

      toast.calls.reset();
      component.finishMail(row());
      put().flush(refused, badRequest);
      expect(toast).toHaveBeenCalledWith(reason);

      toast.calls.reset();
      component.itemToAssign = row();
      component.selectedAssignee = 'u2';
      component.confirmAssign();
      put().flush(refused, badRequest);
      expect(toast).toHaveBeenCalledWith(reason);
      expect(component.itemToAssign.toUserId).toBeNull();
    });
  });
});
