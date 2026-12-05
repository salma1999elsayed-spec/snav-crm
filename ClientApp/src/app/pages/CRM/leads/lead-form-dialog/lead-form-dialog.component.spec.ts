import { ComponentFixture, TestBed } from '@angular/core/testing';
import { provideHttpClient } from '@angular/common/http';
import { provideHttpClientTesting } from '@angular/common/http/testing';
import { provideNoopAnimations } from '@angular/platform-browser/animations';
import { provideRouter } from '@angular/router';
import { MessageService } from 'primeng/api';
import { of, throwError } from 'rxjs';

import { LeadFormDialogComponent, LeadFormSaved } from './lead-form-dialog.component';
import { CrmPageApi } from '../../shared/server-paging';
import { LeadsService } from '../leads.service';
import { DUPLICATE_CHECK_WARNING } from '../lead-account-match';
import { setAccessTokenForTesting } from '../../../../core/auth/auth-session.store';

describe('LeadFormDialogComponent', () => {
  let component: LeadFormDialogComponent;
  let fixture: ComponentFixture<LeadFormDialogComponent>;
  let leads: LeadsService;
  let toast: jasmine.Spy;
  const STATUSES = [
    { label: '--None--', value: null },
    { label: 'New', value: 'New', stateId: 's-new' },
    { label: 'Contacted', value: 'Contacted', stateId: 's-contacted' },
  ];

  /** The leads the server finds for a search, as it sends them. */
  let serverLeads: any[] = [];

  beforeEach(async () => {
    await TestBed.configureTestingModule({
      imports: [LeadFormDialogComponent],
      providers: [provideHttpClient(), provideHttpClientTesting(), provideNoopAnimations(), provideRouter([]), MessageService],
    }).compileComponents();

    leads = TestBed.inject(LeadsService);
    // A new lead is looked for on the server (Leads/page searched by its email, phone and name): none there here.
    serverLeads = [];
    spyOn(TestBed.inject(CrmPageApi), 'page').and.callFake(() => of({ items: serverLeads.map(l => ({ ...l })), total: serverLeads.length }));
    spyOn(leads, 'getLeadStatusOptions').and.returnValue(of(STATUSES));
    spyOn(leads, 'getLeadSource').and.returnValue(of([]));
    toast = spyOn(TestBed.inject(MessageService), 'add');
    fixture = TestBed.createComponent(LeadFormDialogComponent);
    component = fixture.componentInstance;
    fixture.detectChanges();
  });

  const open = (lead: any = null) => {
    component.lead = lead;
    component.visible = true;
    component.ngOnChanges({ visible: { currentValue: true } as any });
  };
  const fillValid = () => Object.assign(component.newLead, { firstName: 'Fresh', lastName: 'Lead', company: 'Veynor' });

  it('names only what is actually missing or invalid', () => {
    open();
    component.newLead.email = 'not-an-email';
    component.saveLead();

    expect(toast).toHaveBeenCalledWith(jasmine.objectContaining({
      summary: 'Missing or Invalid Fields',
      detail: 'First Name is required. Last Name is required. Company is required. Email is not a valid address.',
    }));
  });

  it('does not save a lead whose city, zip or street is invalid, and names the field', () => {
    const add = spyOn(leads, 'add').and.returnValue(of({ data: { id: 'x' } } as any));
    open();
    fillValid();
    Object.assign(component.newLead, { city: 'Cairo 123!', zip: '#', street: 'x'.repeat(101) });
    component.saveLead();

    expect(add).not.toHaveBeenCalled();
    expect(toast).toHaveBeenCalledWith(jasmine.objectContaining({
      detail: 'Street is too long (100 characters at most). City is not a valid city name. Zip/Postal Code is not valid.',
    }));
  });

  it('warns once when the duplicate check could not run, and saves all the same', () => {
    (TestBed.inject(CrmPageApi).page as jasmine.Spy).and.returnValue(throwError(() => ({ status: 500 })));
    const add = spyOn(leads, 'add').and.returnValue(of({ data: { id: 'x' } } as any));
    open();
    fillValid();
    component.newLead.email = 'fresh@veynor.example';
    component.saveLead();

    expect(toast.calls.allArgs().filter(([message]) => message === DUPLICATE_CHECK_WARNING).length).toBe(1);
    expect(add).toHaveBeenCalledTimes(1);
  });

  it('gives no warning when the check ran', () => {
    spyOn(leads, 'add').and.returnValue(of({ data: { id: 'x' } } as any));
    open();
    fillValid();
    component.saveLead();
    expect(toast).not.toHaveBeenCalledWith(DUPLICATE_CHECK_WARNING);
  });

  it('asks for the Amount and Expected Close Date under their fields when the status is Nurturing', () => {
    open();
    fillValid();
    component.newLead.status = 'Nurturing';
    component.leadSubmitted = true;
    expect(component.dealFieldsRequired).toBeTrue();
    expect(component.amountMissing).toBeTrue();
    expect(component.closeDateMissing).toBeTrue();

    component.newLead.amount = 5000;
    component.closeDate = new Date(2026, 11, 31);
    expect(component.amountMissing).toBeFalse();
    expect(component.closeDateMissing).toBeFalse();

    component.newLead.status = 'New';
    component.newLead.amount = null;
    expect(component.dealFieldsRequired).toBeFalse();
    expect(component.amountMissing).toBeFalse();
  });

  it('starts a new lead as New, owned by the signed-in user', () => {
    setAccessTokenForTesting(`x.${btoa(JSON.stringify({ sub: 'me-id', name: 'Salma' }))}.y`);
    open();
    expect(component.newLead.status).toBe('New');
    expect(component.newLead.assignTo).toBe('me-id');
    setAccessTokenForTesting(null);
  });

  it('leaves the status empty when the tenant has no New state', () => {
    (leads.getLeadStatusOptions as jasmine.Spy).and.returnValue(of([STATUSES[0], STATUSES[2]]));
    component.ngOnInit();
    open();
    expect(component.newLead.status).toBeNull();
  });

  it('creates the lead, sets its status and reports it', () => {
    spyOn(leads, 'add').and.returnValue(of({ data: { id: 'new-id' } }) as any);
    const status = spyOn(leads, 'setLeadStatus').and.returnValue(of({ saved: 'server' as const }));
    let saved: LeadFormSaved | undefined;
    component.saved.subscribe(e => saved = e);
    open();
    fillValid();
    component.newLead.status = 'Contacted';

    component.saveLead();

    expect(status).toHaveBeenCalledOnceWith('new-id', 'Contacted');
    expect(saved).toEqual(jasmine.objectContaining({ id: 'new-id', created: true }));
    expect(saved!.lead).toEqual(jasmine.objectContaining({ firstName: 'Fresh', status: 'Contacted' }));
    expect(component.visible).toBeFalse();
  });

  it('Save & New saves, stays open on a blank form and says the lead was saved', () => {
    spyOn(leads, 'add').and.returnValue(of({ data: { id: 'new-id' } }) as any);
    spyOn(leads, 'setLeadStatus').and.returnValue(of({ saved: 'server' as const }));
    open();
    fillValid();

    component.saveLead(true);

    expect(component.visible).toBeTrue();
    expect(component.newLead.firstName).toBe('');
    expect(toast).toHaveBeenCalledWith(jasmine.objectContaining({ summary: 'Lead saved' }));
  });

  it('Save & New creates each lead it is pressed for, and the list hears of every one', () => {
    const add = spyOn(leads, 'add').and.returnValues(of({ data: { id: 'a' } }) as any, of({ data: { id: 'b' } }) as any);
    spyOn(leads, 'setLeadStatus').and.returnValue(of({ saved: 'server' as const }));
    const saved: string[] = [];
    component.saved.subscribe(e => saved.push(e.id!));
    open();
    fillValid();
    component.saveLead(true);
    fillValid();
    component.newLead.email = 'second@veynor.example';
    component.newLead.firstName = 'Second';
    component.saveLead(true);

    expect(add).toHaveBeenCalledTimes(2);
    expect(saved).toEqual(['a', 'b']);
    expect(component.visible).toBeTrue();
  });

  it('refuses a duplicate of a lead already there and points it out', () => {
    const add = spyOn(leads, 'add');
    let pointed: any;
    component.duplicate.subscribe(d => pointed = d);
    component.existingLeads = [{ id: 'old', firstName: 'Mary', lastName: 'Buyer', email: 'mary@veynor.example' }];
    open();
    fillValid();
    component.newLead.email = 'Mary@Veynor.example';

    component.saveLead();

    expect(add).not.toHaveBeenCalled();
    expect(pointed?.id).toBe('old');
  });

  it('refuses a duplicate the server holds, though the list shown does not', () => {
    const add = spyOn(leads, 'add');
    serverLeads = [{ id: 'far', firstName: 'Mary', lastName: 'Buyer', email: 'mary@veynor.example' }];
    open();
    fillValid();
    component.newLead.email = 'mary@veynor.example';

    component.saveLead();

    expect(add).not.toHaveBeenCalled();
    expect(component.duplicateFound?.id).toBe('far');
  });

  it('links to the lead it duplicates, at the top of the form', () => {
    spyOn(leads, 'add').and.returnValue(of({ data: { id: 'new' } } as any));
    component.existingLeads = [{ id: 'old', firstName: 'Mary', lastName: 'Buyer', company: 'Veynor', phone: '0100 123 4567' }];
    open();
    fillValid();
    component.newLead.phone = '01001234567';
    component.newLead.firstName = 'Someone';
    component.newLead.lastName = 'Else';

    component.saveLead();
    fixture.detectChanges();

    expect(component.duplicateFound).toEqual({ id: 'old', name: 'Mary Buyer', company: 'Veynor', matchedOn: 'Phone' });
    const link = document.querySelector('.lf-duplicate a') as HTMLAnchorElement;
    expect(link.textContent!.trim()).toBe('Mary Buyer');
    expect(link.getAttribute('href')).toBe('/crm/leads/detail/old');

    // A Save that finds no duplicate clears it.
    component.existingLeads = [];
    component.saveLead();
    expect(component.duplicateFound).toBeNull();
  });

  describe('editing', () => {
    const lead = { id: 'b2', status: 'New', firstName: 'Mary', lastName: 'Buyer', company: 'Veynor', email: '', phone: '', website: '' };

    it('starts the Description box on the note, not on the name line', () => {
      open({ ...lead, description: 'Mary Buyer', desc: 'Met at the expo', note: 'Met at the expo' });
      expect(component.newLead.desc).toBe('Met at the expo');
    });

    it('saves what the Description box holds', () => {
      const save = spyOn(leads, 'saveLeadEdit').and.returnValue(of({ saved: 'server' as const }));
      open({ ...lead, description: 'Mary Buyer', desc: 'Met at the expo', note: 'Met at the expo' });
      component.newLead.desc = '';
      component.saveLead();
      const form = save.calls.mostRecent().args[1];
      expect(leads.toLeadDto(form)).toEqual(jasmine.objectContaining({ note: '', description: 'Mary Buyer' }));
    });

    it('saves the edit and changes the status only when it changed', () => {
      const save = spyOn(leads, 'saveLeadEdit').and.returnValue(of({ saved: 'server' as const }));
      const status = spyOn(leads, 'setLeadStatus').and.returnValue(of({ saved: 'server' as const }));
      open(lead);
      component.newLead.firstName = 'Mary Ann';
      component.saveLead();
      expect(save).toHaveBeenCalledOnceWith('b2', jasmine.objectContaining({ firstName: 'Mary Ann' }));
      expect(status).not.toHaveBeenCalled();

      open(lead);
      component.newLead.status = 'Contacted';
      component.saveLead();
      expect(status).toHaveBeenCalledOnceWith('b2', 'Contacted');
    });

    it('stays open with what was typed, and says why, when the server refuses the edit', () => {
      spyOn(leads, 'saveLeadEdit').and.returnValue(throwError(() => ({ status: 400, error: { title: "Currency 'x' does not exist." } })));
      open(lead);
      component.newLead.firstName = 'Mary Ann';
      component.saveLead();
      expect(toast).toHaveBeenCalledWith(jasmine.objectContaining({ severity: 'error', detail: "Currency 'x' does not exist." }));
      expect(component.visible).toBeTrue();
      expect(component.newLead.firstName).toBe('Mary Ann');
      expect(component.saving).toBeFalse();
    });
  });
});
