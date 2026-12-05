import { ComponentFixture, TestBed, waitForAsync } from '@angular/core/testing';
import { provideHttpClient } from '@angular/common/http';
import { provideHttpClientTesting } from '@angular/common/http/testing';
import { provideNoopAnimations } from '@angular/platform-browser/animations';
import { provideRouter } from '@angular/router';
import { ConfirmationService, MessageService } from 'primeng/api';
import { ToastModule } from 'primeng/toast';
import { of } from 'rxjs';
import { provideAllPermissions } from '../../permission/permission.testing';
import { ReactiveFormsModule } from '@angular/forms';
import { ButtonModule } from 'primeng/button';
import { DropdownModule } from 'primeng/dropdown';
import { InputTextModule } from 'primeng/inputtext';
import { InputTextareaModule } from 'primeng/inputtextarea';
import { KeyFilterModule } from 'primeng/keyfilter';

import { LeadsService } from '../leads.service';
import { ViewEditLeadsComponent } from './view-edit-leads.component';

describe('ViewEditLeadsComponent', () => {
  let component: ViewEditLeadsComponent;
  let fixture: ComponentFixture<ViewEditLeadsComponent>;
  // The tests grant every permission.

  beforeEach(waitForAsync(() => {
    TestBed.configureTestingModule({
      // No NgModule declares this component; it is declared with every module its template uses.
      declarations: [ViewEditLeadsComponent],
      imports: [ToastModule, ReactiveFormsModule, ButtonModule, DropdownModule, InputTextModule, InputTextareaModule, KeyFilterModule],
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
    fixture = TestBed.createComponent(ViewEditLeadsComponent);
    component = fixture.componentInstance;
    fixture.detectChanges();
  });

  it('should create', () => {
    expect(component).toBeTruthy();
  });

  describe('the Description', () => {
    const ID = 'b2b2b2b2-b2b2-42b2-82b2-b2b2b2b2b2b2';
    const dto = () => (component as any).toDto();

    it('shows the note, not the name line', () => {
      spyOn(TestBed.inject(LeadsService), 'getById').and.returnValue(of({ id: ID, firstName: 'Mary', lastName: 'Buyer', description: 'Mary Buyer', note: 'Met at the expo' } as any));
      (component as any).loadLead(ID);
      expect(component.leadForm.value.description).toBe('Met at the expo');
    });

    it('saves as the note, a new lead taking its name as the description', () => {
      component.leadForm.patchValue({ firstName: 'Mary', lastName: 'Buyer', description: 'Wants a demo' });
      expect(dto()).toEqual(jasmine.objectContaining({ note: 'Wants a demo', description: 'Mary Buyer' }));
    });

    it('leaves an existing lead\'s name line to the server', () => {
      component.editId = ID;
      component.leadForm.patchValue({ firstName: 'Mary', lastName: 'Buyer', description: 'Wants a demo' });
      expect(dto().note).toBe('Wants a demo');
      expect('description' in dto()).toBeFalse();
    });
  });
});
