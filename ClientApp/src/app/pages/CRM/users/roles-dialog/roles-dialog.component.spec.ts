import { ComponentFixture, TestBed } from '@angular/core/testing';
import { By } from '@angular/platform-browser';
import { provideNoopAnimations } from '@angular/platform-browser/animations';
import { MessageService } from 'primeng/api';
import { Dialog } from 'primeng/dialog';
import { Subject } from 'rxjs';

import { CrmRole, RoleService } from '../role.service';
import { RolesDialogComponent } from './roles-dialog.component';

describe('RolesDialogComponent', () => {
  let fixture: ComponentFixture<RolesDialogComponent>;
  let answer: Subject<CrmRole[] | null>;
  let list: jasmine.Spy;

  beforeEach(() => {
    answer = new Subject();
    list = jasmine.createSpy('list').and.callFake(() => answer);
    TestBed.configureTestingModule({
      imports: [RolesDialogComponent],
      providers: [provideNoopAnimations(), MessageService, { provide: RoleService, useValue: { list } }],
    });
    fixture = TestBed.createComponent(RolesDialogComponent);
    fixture.componentRef.setInput('visible', true);
    fixture.detectChanges();
  });

  afterEach(() => fixture.destroy());

  const shown = (test: string) => fixture.debugElement.query(By.css(`[data-test="${test}"]`));
  const onShow = () => {
    fixture.debugElement.query(By.directive(Dialog)).componentInstance.onShow.emit();
    fixture.detectChanges();
  };

  it('says the roles are loading while they are read, and claims nothing about the gateway', () => {
    expect(shown('roles-loading').nativeElement.textContent).toContain('Loading the roles...');
    expect(shown('roles-unreachable')).toBeNull();
  });

  it('reads the roles when the dialog shows, then shows them', () => {
    list.calls.reset();
    onShow();
    expect(list).toHaveBeenCalledTimes(1);
    expect(shown('roles-loading')).not.toBeNull();

    answer.next([{ id: 'r1', name: 'CEO', parentRoleId: '' }]);
    fixture.detectChanges();
    expect(shown('roles-loading')).toBeNull();
    expect(fixture.debugElement.query(By.css('.name')).nativeElement.textContent).toBe('CEO');
  });

  it("shows the server's reason when the read fails", () => {
    onShow();
    answer.error(new Error('The roles are down.'));
    fixture.detectChanges();
    expect(shown('roles-loading')).toBeNull();
    expect(shown('roles-unreachable')).toBeNull();
    expect(fixture.debugElement.query(By.css('.error')).nativeElement.textContent).toContain('The roles are down.');
  });

  it('says the gateway cannot reach them only once it has answered so', () => {
    onShow();
    answer.next(null);
    fixture.detectChanges();
    expect(shown('roles-loading')).toBeNull();
    expect(shown('roles-unreachable').nativeElement.textContent).toContain('which this gateway cannot reach yet');
  });
});
