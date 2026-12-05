import { ComponentFixture, TestBed, waitForAsync } from '@angular/core/testing';
import { provideHttpClient } from '@angular/common/http';
import { provideHttpClientTesting } from '@angular/common/http/testing';
import { provideNoopAnimations } from '@angular/platform-browser/animations';
import { provideRouter } from '@angular/router';
import { ConfirmationService, MessageService } from 'primeng/api';
import { of } from 'rxjs';
import { provideAllPermissions } from '../../permission/permission.testing';
import { ActivitiesModule } from '../activities.modules';

import { ViewEditActivitiesComponent } from './view-edit-activities.component';

describe('ViewEditActivitiesComponent', () => {
  let component: ViewEditActivitiesComponent;
  let fixture: ComponentFixture<ViewEditActivitiesComponent>;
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
    fixture = TestBed.createComponent(ViewEditActivitiesComponent);
    component = fixture.componentInstance;
    fixture.detectChanges();
  });

  it('should create', () => {
    expect(component).toBeTruthy();
  });

  describe('long meeting notes', () => {
    const NOTES = `${'Agreed'.repeat(80)}\nSecond line\n\nThird line`;

    const show = (mode: 'view' | 'edit') => {
      (fixture.nativeElement as HTMLElement).style.width = '360px';
      document.body.appendChild(fixture.nativeElement);
      component.loading = false;
      component.missingReason = null;
      component.record = { id: 'm1', agenda: NOTES, summary: NOTES };
      component.form.patchValue({ agenda: NOTES, summary: NOTES });
      component.mode = mode;
      fixture.detectChanges();
    };
    afterEach(() => (fixture.nativeElement as HTMLElement).remove());

    it('wrap on the page, keeping their line breaks', () => {
      show('view');
      const agenda = Array.from(fixture.nativeElement.querySelectorAll('crm-description') as NodeListOf<HTMLElement>)
        .find(el => el.textContent!.includes('Second line'))!;
      expect(agenda).toBeTruthy();
      expect(agenda.scrollWidth).toBeLessThanOrEqual(agenda.clientWidth + 1);
      expect(agenda.getBoundingClientRect().height).toBeGreaterThan(40);
    });

    it('are edited in a box that grows downwards, not a one-line input', () => {
      show('edit');
      for (const name of ['agenda', 'summary', 'nextSteps', 'actionPoints']) {
        const box = fixture.nativeElement.querySelector(`[formcontrolname="${name}"]`) as HTMLElement;
        expect(box.tagName).withContext(name).toBe('TEXTAREA');
      }
      const agenda = fixture.nativeElement.querySelector('textarea[formcontrolname="agenda"]') as HTMLTextAreaElement;
      expect(agenda.scrollWidth).toBeLessThanOrEqual(agenda.clientWidth + 1);
      expect(getComputedStyle(agenda).whiteSpace).toBe('pre-wrap');
    });
  });
});
