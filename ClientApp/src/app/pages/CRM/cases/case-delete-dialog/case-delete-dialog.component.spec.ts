import { ComponentFixture, TestBed } from '@angular/core/testing';
import { NoopAnimationsModule } from '@angular/platform-browser/animations';
import { MessageService } from 'primeng/api';
import { Subject } from 'rxjs';

import { CaseAccessService, CaseDeleteDialogComponent } from './case-delete-dialog.component';
import { CaseApiService } from '../case-api.service';
import { ActivityAccessService } from '../../shared/activity-access.service';

const CASE_ID = 'ca5eca5e-ca5e-4ca5-8ca5-ca5eca5eca5e';
const ME = '11111111-1111-4111-8111-111111111111';
const SOMEONE_ELSE = '22222222-2222-4222-8222-222222222222';

describe('CaseDeleteDialogComponent', () => {
  let fixture: ComponentFixture<CaseDeleteDialogComponent>;
  let component: CaseDeleteDialogComponent;
  let caseApi: jasmine.SpyObj<CaseApiService>;
  let messages: MessageService;
  let answer: Subject<void>;

  beforeEach(() => {
    answer = new Subject<void>();
    caseApi = jasmine.createSpyObj<CaseApiService>('CaseApiService', ['delete']);
    caseApi.delete.and.returnValue(answer);
    TestBed.configureTestingModule({
      imports: [CaseDeleteDialogComponent, NoopAnimationsModule],
      providers: [MessageService, { provide: CaseApiService, useValue: caseApi }],
    });
    messages = TestBed.inject(MessageService);
    fixture = TestBed.createComponent(CaseDeleteDialogComponent);
    component = fixture.componentInstance;
    component.kase = { id: CASE_ID, caseNumber: 'C-CA5ECA5E' };
    component.visible = true;
    fixture.detectChanges();
  });

  it('asks before deleting, naming the case', () => {
    expect(document.body.textContent).toContain('Are you sure you want to delete Case C-CA5ECA5E?');
    expect(caseApi.delete).not.toHaveBeenCalled();
  });

  it('deletes the case on confirm and closes once the server has', () => {
    const deleted = jasmine.createSpy('deleted');
    const closed = jasmine.createSpy('visibleChange');
    component.deleted.subscribe(deleted);
    component.visibleChange.subscribe(closed);
    spyOn(messages, 'add');

    component.confirm();
    expect(caseApi.delete).toHaveBeenCalledOnceWith(CASE_ID);
    expect(component.deleting).toBeTrue();
    component.close();
    expect(closed).not.toHaveBeenCalled();

    answer.next();
    expect(deleted).toHaveBeenCalledOnceWith(CASE_ID);
    expect(closed).toHaveBeenCalledWith(false);
    expect(messages.add).toHaveBeenCalledWith(jasmine.objectContaining({ severity: 'success' }));
  });

  it('stays open and says why when the server refuses', () => {
    const deleted = jasmine.createSpy('deleted');
    component.deleted.subscribe(deleted);
    component.confirm();
    answer.error({ status: 403 });
    expect(deleted).not.toHaveBeenCalled();
    expect(component.visible).toBeTrue();
    expect(component.error).toContain('case owner');
  });
});

describe('CaseAccessService', () => {
  function access(isAdmin: boolean, me: string): CaseAccessService {
    const activityAccess = new ActivityAccessService();
    activityAccess.isAdmin = isAdmin;
    const original = activityAccess.canManage.bind(activityAccess);
    spyOn(activityAccess, 'canManage').and.callFake(o => original(o, me));
    TestBed.configureTestingModule({ providers: [{ provide: ActivityAccessService, useValue: activityAccess }] });
    return TestBed.inject(CaseAccessService);
  }

  it('lets the owner delete their case', () => {
    expect(access(false, ME).canDelete({ id: CASE_ID, ownerId: ME })).toBeTrue();
  });

  it('does not offer Delete on a case someone else owns', () => {
    expect(access(false, ME).canDelete({ id: CASE_ID, ownerId: SOMEONE_ELSE })).toBeFalse();
  });

  it('lets an administrator delete any case', () => {
    expect(access(true, ME).canDelete({ id: CASE_ID, ownerId: SOMEONE_ELSE })).toBeTrue();
  });
});
