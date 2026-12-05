import { ComponentFixture, TestBed } from '@angular/core/testing';
import { provideHttpClient } from '@angular/common/http';
import { provideHttpClientTesting } from '@angular/common/http/testing';
import { provideNoopAnimations } from '@angular/platform-browser/animations';
import { provideRouter } from '@angular/router';
import { ConfirmationService, MessageService } from 'primeng/api';
import { of, throwError } from 'rxjs';
import { provideAllPermissions } from '../../permission/permission.testing';

import { CrmHomeComponent } from './home.component';
import { ContactService } from '../../contacts/contact.service';
import { LeadsService } from '../leads.service';
import { DashboardService } from '../../dashboard/dashboard.service';
import { CrmPageApi } from '../../shared/server-paging';

describe('CrmHomeComponent', () => {
  let component: CrmHomeComponent;
  let fixture: ComponentFixture<CrmHomeComponent>;
  // The tests grant every permission.

  beforeEach(async () => {
    await TestBed.configureTestingModule({
      imports: [CrmHomeComponent],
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

    fixture = TestBed.createComponent(CrmHomeComponent);
    component = fixture.componentInstance;
    fixture.detectChanges();
  });

  it('should create', () => {
    expect(component).toBeTruthy();
  });

  it("reads a deal's created date from createdAt, never today's date", () => {
    const row = (dto: any) => (component as any).toOpportunityRow(dto);
    expect(row({ id: 'd1', createdAt: '2026-03-04T09:30:00Z' }).createdDate.toISOString()).toBe('2026-03-04T09:30:00.000Z');
    expect(row({ id: 'd1' }).createdDate).toBeNull();
  });

  describe('the figures', () => {
    const down = () => throwError(() => ({ status: 500 }));
    const page = () => TestBed.inject(CrmPageApi);
    const text = () => (fixture.nativeElement as HTMLElement).textContent || '';
    const figures = () => Array.from((fixture.nativeElement as HTMLElement).querySelectorAll('.stat-num')).map(el => el.textContent!.trim());
    const note = () => (fixture.nativeElement as HTMLElement).querySelector('[data-test="home-read-note"]');
    const load = () => { (component as any).loadRecords(); fixture.detectChanges(); };

    it('shows a dash and says what could not be read: a failed read is not a 0', () => {
      spyOn(page(), 'page').and.callFake((entity: string) => (entity === 'Accounts' ? of({ items: [], total: 3 }) : down()) as any);
      spyOn(TestBed.inject(LeadsService), 'LoadDate').and.returnValue(down());
      spyOn(TestBed.inject(DashboardService), 'getSummary').and.returnValue(down());
      load();

      expect(figures()).toEqual(['—', '—', '3', '—']);
      expect(note()!.textContent).toContain('leads, contacts, opportunities, the new lead count and open pipeline');
      expect(note()!.textContent).not.toContain('accounts');
      expect(text()).toContain('— New');
      expect(text()).toContain('— open');
      expect(text()).toContain('Leads could not be read');
      expect(text()).toContain('Contacts could not be read');
      expect(text()).toContain('Opportunities could not be read');
      expect(text()).not.toContain('No leads to show');
    });

    it('a real 0 stays a 0, with nothing to explain', () => {
      spyOn(page(), 'page').and.returnValue(of({ items: [], total: 0 }) as any);
      spyOn(TestBed.inject(LeadsService), 'LoadDate').and.returnValue(of({ Data: [], TotalCount: 0 }) as any);
      spyOn(TestBed.inject(DashboardService), 'getSummary').and.returnValue(of({ status: 200, data: {} }) as any);
      load();

      expect(figures()).toEqual(['0', '0', '0', '0']);
      expect(note()).toBeNull();
      expect(text()).toContain('No leads to show');
      expect(text()).toContain('$0 open');
    });
  });

  describe('New Lead', () => {
    it('sends the Description as the note, with the name as the description', () => {
      const add = spyOn(TestBed.inject(LeadsService), 'add').and.returnValue(of({ data: {} } as any));
      Object.assign(component.newLead, { firstName: 'Mary', lastName: 'Buyer', company: 'Veynor', desc: 'Met at the expo' });
      component.saveNewLead();
      expect(add).toHaveBeenCalledOnceWith(jasmine.objectContaining({ note: 'Met at the expo', description: 'Mary Buyer' }));
    });
  });

  describe('New Contact', () => {
    const ACCOUNT = '7c9e6679-7425-40de-944b-e07fc1f90ae7';
    let add: jasmine.Spy;
    let toast: jasmine.Spy;
    beforeEach(() => {
      add = spyOn(TestBed.inject(ContactService), 'add').and.returnValue(of({ data: { id: 'c1' } } as any));
      toast = spyOn((component as any).messageService, 'add');
      component.openNewContact();
      // The account as the picker hands it over: its id, and its name from (picked).
      Object.assign(component.newContact, { lastName: 'Saleh', accountId: ACCOUNT, accountName: 'Veynor' });
    });

    it('asks for a phone or an email when both are empty', () => {
      component.saveNewContact();
      expect(add).not.toHaveBeenCalled();
      expect(toast).toHaveBeenCalledWith(jasmine.objectContaining({ detail: 'Please provide at least a Phone number or an Email address.' }));
    });

    it('saves with a phone only, or an email only', () => {
      component.newContact.phone = '+20 100 000 0000';
      component.saveNewContact();
      expect(add).toHaveBeenCalledTimes(1);

      (component as any).saving = false;
      component.openNewContact();
      Object.assign(component.newContact, { lastName: 'Adel', accountId: ACCOUNT, accountName: 'Veynor', email: 'mona@veynor.example' });
      component.saveNewContact();
      expect(add).toHaveBeenCalledTimes(2);
    });
  });
});
