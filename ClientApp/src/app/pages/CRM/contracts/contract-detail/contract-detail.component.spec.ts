import { ComponentFixture, TestBed } from '@angular/core/testing';
import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { provideNoopAnimations } from '@angular/platform-browser/animations';
import { ActivatedRoute, convertToParamMap, provideRouter } from '@angular/router';
import { MessageService } from 'primeng/api';
import { of } from 'rxjs';
import { provideAllPermissions } from '../../permission/permission.testing';

import { PermissionService } from '../../permission/permission.service';
import { ContractStatus } from '../contract.models';
import { ContractDetailComponent } from './contract-detail.component';

const ID = '00000000-0000-4000-8000-0000000000d1';
const ACCOUNT = '00000000-0000-4000-8000-0000000000c1';
const OPP = '00000000-0000-4000-8000-0000000000e1';

/** A ContractResponse as the server sends it. */
const serverRow = (over: any = {}) => ({
  id: ID, contractNumber: 'CT-00007', accountId: ACCOUNT, accountName: 'Acme', status: 'Draft',
  startDate: '2026-01-15T00:00:00Z', endDate: '2099-01-14T00:00:00Z', contractValue: 5000, renewalTerms: '',
  description: 'Support', createdAt: '2026-01-10T09:00:00Z', ...over,
});

describe('ContractDetailComponent, against the server', () => {
  let http: HttpTestingController;
  let fixture: ComponentFixture<ContractDetailComponent>;
  let component: ContractDetailComponent;
  let toast: jasmine.Spy;

  beforeEach(async () => {
    await TestBed.configureTestingModule({
      imports: [ContractDetailComponent],
      providers: [
        provideHttpClient(), provideHttpClientTesting(), provideNoopAnimations(), provideRouter([]),
        provideAllPermissions(),
        { provide: ActivatedRoute, useValue: { paramMap: of(convertToParamMap({ id: ID })) } },
      ],
    }).compileComponents();
    http = TestBed.inject(HttpTestingController);
    spyOn(TestBed.inject(PermissionService), 'hasPermission').and.callFake(async () => true);
  });

  const contractRead = () => http.expectOne(r => r.method === 'POST' && r.url.endsWith('/Contracts/v1/page'));
  const answerRead = (row: any | null) => contractRead().flush({ status: 200, data: { items: row ? [row] : [], pageInfo: { totalItems: row ? 1 : 0 } } });
  const answerWrite = (row: any) => http.expectOne(r => r.method === 'PUT').flush({ status: 200, data: row });
  const nameRead = () => http.expectOne(r => r.method === 'POST' && r.url.endsWith('/Opportunitys/v1/page'));

  /** Opens the page on its contract's route; the read is left for the test to answer. */
  const create = () => {
    fixture = TestBed.createComponent(ContractDetailComponent);
    component = fixture.componentInstance;
    fixture.detectChanges();
    toast = spyOn(fixture.debugElement.injector.get(MessageService), 'add');
  };
  /** Opens the page and answers its read with this contract. */
  const open = async (row: any) => {
    create();
    answerRead(row);
    await fixture.whenStable();
    fixture.detectChanges();
  };

  const page = () => fixture.nativeElement as HTMLElement;
  const badge = () => page().querySelector('h4 .pb-badge')?.textContent?.trim();
  const buttons = () => (Array.from(page().querySelectorAll('button')) as HTMLButtonElement[]);
  const stepButtons = () => buttons().map(b => (b.textContent || '').trim()).filter(t => t && t !== 'Edit');
  const click = (label: string) => buttons().find(b => (b.textContent || '').trim() === label)!.click();

  const MOVES: [ContractStatus, ContractStatus, string, string[]][] = [
    ['Draft', 'In Approval Process', 'Submit for Approval', ['Back to Draft', 'Activate']],
    ['Draft', 'Activated', 'Activate', ['Terminate']],
    ['In Approval Process', 'Draft', 'Back to Draft', ['Submit for Approval', 'Activate']],
    ['In Approval Process', 'Activated', 'Activate', ['Terminate']],
    ['Activated', 'Terminated', 'Terminate', []],
  ];

  MOVES.forEach(([from, to, label, next]) => {
    it(`shows ${to} and its own buttons as soon as "${label}" on a ${from} contract is saved`, async () => {
      await open(serverRow({ status: from }));
      expect(badge()).toBe(from);

      click(label);
      answerRead(serverRow({ status: from }));
      answerWrite(serverRow({ status: to }));
      fixture.detectChanges();

      expect(badge()).toBe(to);
      expect(stepButtons()).toEqual(next);
      expect(toast.calls.mostRecent().args[0]).toEqual(jasmine.objectContaining({ severity: 'success', detail: `Contract CT-00007 is now ${to}.` }));
    });
  });

  it('adds Activated to the page\'s dates and history from the server\'s answer', async () => {
    await open(serverRow());
    click('Activate');
    answerRead(serverRow());
    answerWrite(serverRow({ status: 'Activated', activatedDate: '2026-02-01T08:00:00Z' }));
    fixture.detectChanges();
    expect(component.contract?.activatedDate).toBe('2026-02-01T08:00:00.000Z');
    expect(component.history.map(h => h.action)).toEqual(['Activated', 'Created']);
  });

  it('holds the buttons while a change is on its way, so a second click sends nothing', async () => {
    await open(serverRow());
    click('Submit for Approval');
    fixture.detectChanges();
    expect(buttons().find(b => (b.textContent || '').includes('Activate'))!.disabled).toBeTrue();
    component.changeStatus('Activated');
    answerRead(serverRow());
    http.expectOne(r => r.method === 'PUT').flush({ status: 200, data: serverRow({ status: 'In Approval Process' }) });
    expect(component.busy).toBeFalse();
  });

  it('gives the server\'s reason when it refuses, and reads again to show what it holds', async () => {
    await open(serverRow());
    click('Submit for Approval');
    answerRead(serverRow());
    http.expectOne(r => r.method === 'PUT').flush({ status: 409, title: 'Conflict', errors: { ex: ['A contract in "Activated" can only move to "Terminated".'] }, data: null });
    expect(toast.calls.mostRecent().args[0]).toEqual(jasmine.objectContaining({
      severity: 'warn', summary: 'Not changed', detail: 'A contract in "Activated" can only move to "Terminated".',
    }));
    answerRead(serverRow({ status: 'Activated' }));
    fixture.detectChanges();
    expect(badge()).toBe('Activated');
    expect(stepButtons()).toEqual(['Terminate']);
  });

  it('shows the terms the server saved after an edit', async () => {
    await open(serverRow());
    component.contractForm!.openEdit(component.contract!);
    component.contractForm!.form.description = 'Renewed terms';
    component.contractForm!.save();
    answerRead(serverRow());
    answerWrite(serverRow({ description: 'Renewed terms (as saved)' }));
    fixture.detectChanges();
    expect(component.contract?.description).toBe('Renewed terms (as saved)');
    expect(toast.calls.mostRecent().args[0]).toEqual(jasmine.objectContaining({ summary: 'Saved' }));
  });

  it('shows a loader while it reads, then the contract', async () => {
    create();
    fixture.detectChanges();
    expect(page().querySelector('[data-test="contract-loading"]')).not.toBeNull();
    answerRead(serverRow());
    fixture.detectChanges();
    expect(page().querySelector('[data-test="contract-loading"]')).toBeNull();
    expect(page().textContent).toContain('CT-00007');
  });

  it('says why it could not be read, not that the contract is gone, and can try again', () => {
    create();
    contractRead().flush({ title: 'The CRM database is down.' }, { status: 500, statusText: 'Server Error' });
    fixture.detectChanges();
    const error = () => page().querySelector('[data-test="contract-error"]') as HTMLElement | null;
    expect(error()?.textContent).toContain('The CRM database is down.');
    expect(page().textContent).not.toContain('Contract not found');

    (error()!.querySelector('button') as HTMLButtonElement).click();
    answerRead(serverRow());
    fixture.detectChanges();
    expect(error()).toBeNull();
    expect(component.contract?.contractNumber).toBe('CT-00007');
  });

  it('says the Contracts route is missing for a real 404, and that the contract is gone when the server has none', () => {
    create();
    contractRead().flush('', { status: 404, statusText: 'Not Found' });
    fixture.detectChanges();
    expect(component.loadError).toBe('Contracts are not available yet: the API gateway has no Contracts route.');

    component.load();
    answerRead(null);
    fixture.detectChanges();
    expect(component.notFound).toBeTrue();
    expect(component.loadError).toBe('');
    expect(page().textContent).toContain('Contract not found');
  });

  describe('the Opportunity field', () => {
    const link = () => page().querySelector('a[href*="opportunity-detail"]') as HTMLAnchorElement | null;

    it('shows a dash until the deal\'s name is read by id, then the name, and keeps the link', async () => {
      await open(serverRow({ opportunityId: OPP }));
      expect(link()?.getAttribute('href')).toContain(OPP);
      expect(link()?.textContent?.trim()).toBe('—');

      const read = nameRead();
      expect(read.request.body.filters).toEqual({ Id: { value: OPP, conOp: 3 } });
      read.flush({ status: 200, data: { items: [{ id: OPP, description: 'Veynor Renewal' }], pageInfo: { totalItems: 1 } } });
      fixture.detectChanges();
      expect(link()?.textContent?.trim()).toBe('Veynor Renewal');
    });

    it('never says "Opportunity": a deal that cannot be read stays a dash, with the link', async () => {
      await open(serverRow({ opportunityId: OPP }));
      nameRead().flush('', { status: 503, statusText: 'Unavailable' });
      fixture.detectChanges();
      expect(link()?.textContent?.trim()).toBe('—');
    });

    it('keeps the name through a status change, without reading it again', async () => {
      await open(serverRow({ opportunityId: OPP }));
      nameRead().flush({ status: 200, data: { items: [{ id: OPP, description: 'Veynor Renewal' }], pageInfo: { totalItems: 1 } } });
      fixture.detectChanges();

      click('Activate');
      answerRead(serverRow({ opportunityId: OPP }));
      answerWrite(serverRow({ opportunityId: OPP, status: 'Activated' }));
      fixture.detectChanges();
      http.expectNone(r => r.url.endsWith('/Opportunitys/v1/page'));
      expect(link()?.textContent?.trim()).toBe('Veynor Renewal');
    });

    it('reads no deal for a contract with none, and shows a dash without a link', async () => {
      await open(serverRow());
      http.expectNone(r => r.url.endsWith('/Opportunitys/v1/page'));
      expect(link()).toBeNull();
    });
  });
});
