import { ComponentFixture, TestBed } from '@angular/core/testing';
import { provideHttpClient } from '@angular/common/http';
import { provideHttpClientTesting } from '@angular/common/http/testing';
import { provideNoopAnimations } from '@angular/platform-browser/animations';
import { provideRouter } from '@angular/router';
import { ConfirmationService, MessageService } from 'primeng/api';
import { of } from 'rxjs';
import { provideAllPermissions } from '../../permission/permission.testing';

import { AccountsService } from '../../accounts/accounts.service';
import { OpportunityDetailComponent } from './opportunity-detail.component';
import { RecordTimelineService } from '../../shared/record-timeline.service';
import { currentAccessToken, setAccessTokenForTesting } from '../../../../core/auth/auth-session.store';

const OPP_ID = '5e5e5e5e-5e5e-45e5-85e5-5e5e5e5e5e5e';
const ACCOUNT_ID = '7c9e6679-7425-40de-944b-e07fc1f90ae7';
const USER_ID = 'ff8a8010-c722-46c6-b9d5-733b9be2ecdf';
const OTHER_ID = '0b1c2d3e-4f50-4617-8829-3a4b5c6d7e8f';

function jwt(claims: Record<string, unknown>): string {
  const encode = (o: unknown) => btoa(JSON.stringify(o)).replace(/=/g, '').replace(/\+/g, '-').replace(/\//g, '_');
  return [encode({ alg: 'none' }), encode(claims), 'sig'].join('.');
}

/** An opportunity as GET Opportunitys/v1/{id} returns it. */
const SERVER_OPP = {
  id: OPP_ID,
  description: 'Ammar Taha',
  accountId: ACCOUNT_ID,
  assignTo: USER_ID,
  createdBy: OTHER_ID,
  expectedCloseDate: '2026-10-14',
};

describe('OpportunityDetailComponent with a server record', () => {
  let component: OpportunityDetailComponent;
  let fixture: ComponentFixture<OpportunityDetailComponent>;
  let accounts: AccountsService;
  let savedToken: string | null;

  beforeEach(async () => {
    savedToken = currentAccessToken();
    setAccessTokenForTesting(jwt({ sub: USER_ID, name: 'Salma Elsayed' }));

    await TestBed.configureTestingModule({
      imports: [OpportunityDetailComponent],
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

    accounts = TestBed.inject(AccountsService);
    fixture = TestBed.createComponent(OpportunityDetailComponent);
    component = fixture.componentInstance;
    fixture.detectChanges();
  });

  afterEach(() => {
    if (savedToken === null) { setAccessTokenForTesting(null); } else { setAccessTokenForTesting(savedToken); }
  });

  const load = (dto: Record<string, unknown> = SERVER_OPP) => {
    (component as any).loadRealOppAccountAndFinish(dto);
    fixture.detectChanges();
  };

  const fieldValue = (label: string): string => {
    const field = Array.from(fixture.nativeElement.querySelectorAll('.opp-field') as NodeListOf<HTMLElement>)
      .find(f => f.querySelector('.opp-field-label')?.textContent?.trim() === label);
    return field?.querySelector('.opp-field-value')?.textContent?.replace(/\s+/g, ' ').trim() ?? '';
  };

  it('lists the contact roles the server returns with the deal, the primary first', () => {
    spyOn(accounts, 'getById').and.returnValue(of({ id: ACCOUNT_ID, name: 'Veynor' } as any));
    const CONTACT_ID = 'c0c0c0c0-c0c0-40c0-80c0-c0c0c0c0c0c1';
    load({
      ...SERVER_OPP,
      contactRoles: [{ id: 'a0a0a0a0-a0a0-40a0-80a0-a0a0a0a0a0a1', contactId: CONTACT_ID, contactName: 'Omar Saleh', role: 'Economic Buyer', isPrimary: true }],
    });
    expect(component.contactRoles.length).toBe(1);
    expect(component.contactRoles[0]).toEqual(jasmine.objectContaining({
      opportunityId: OPP_ID, contactId: CONTACT_ID, contactName: 'Omar Saleh', role: 'Economic Buyer', isPrimary: true,
    }));
  });

  it('shows the date the server created the deal, not the time the page was opened', () => {
    spyOn(accounts, 'getById').and.returnValue(of({ id: ACCOUNT_ID, name: 'Veynor' } as any));
    load({ ...SERVER_OPP, createdAt: '2026-03-04T09:30:00Z' });
    expect(component.opp!.createdDate?.toISOString()).toBe('2026-03-04T09:30:00.000Z');
  });

  it('shows a dash for a deal the server sent no created date for', () => {
    spyOn(accounts, 'getById').and.returnValue(of({ id: ACCOUNT_ID, name: 'Veynor' } as any));
    load();
    expect(component.opp!.createdDate).toBeNull();
    expect(fieldValue('Created Date')).toBe('—');
  });

  it('names the account, read by its id', () => {
    spyOn(accounts, 'getById').and.returnValue(of({ id: ACCOUNT_ID, name: 'Veynor' } as any));
    load();
    expect(component.opp!.accountName).toBe('Veynor');
    expect(fieldValue('Account Name')).toBe('Veynor');
  });

  it('reads the account on its own, by its id', () => {
    const getById = spyOn(accounts, 'getById').and.returnValue(of({ id: ACCOUNT_ID, description: 'Veynor' } as any));
    load();
    expect(getById).toHaveBeenCalledWith(ACCOUNT_ID);
    expect(component.opp!.accountName).toBe('Veynor');
  });

  it("shows the owner's name and who created the record, instead of the owner's id twice", () => {
    spyOn(accounts, 'getById').and.returnValue(of({ id: ACCOUNT_ID, description: 'Veynor' } as any));
    load();
    expect(component.opp!.ownerAlias).toBe('Salma Elsayed');
    expect(fieldValue('Opportunity Owner')).toMatch('Salma Elsayed$');
    expect(fieldValue('Created By')).toBe('User 0b1c2d3e');
    expect(fixture.nativeElement.textContent).not.toContain(USER_ID);
  });

  it('shows a dash for Created By when the server does not say', () => {
    spyOn(accounts, 'getById').and.returnValue(of({ id: ACCOUNT_ID, name: 'Veynor' } as any));
    load({ ...SERVER_OPP, createdBy: undefined });
    expect(fieldValue('Created By')).toBe('—');
  });

  it("starts at its stage's probability instead of 0%", () => {
    spyOn(accounts, 'getById').and.returnValue(of({ id: ACCOUNT_ID, name: 'Veynor' } as any));
    load();
    expect(component.opp!.stage).toBe('Qualify');
    expect(component.opp!.probability).toBe(component.stageToProb['Qualify']);
    expect(fieldValue('Probability (%)')).toContain(`${component.stageToProb['Qualify']}%`);
  });

  it('lists no made-up activities: only ones logged on this page', () => {
    expect(component.activities).toEqual([]);
    spyOn(accounts, 'getById').and.returnValue(of({ id: ACCOUNT_ID, name: 'Veynor' } as any));
    load();
    spyOn(TestBed.inject(RecordTimelineService), 'logCall').and.returnValue(of('00000000-0000-4000-8000-0000000000a1'));
    component.onActivitySave({ kind: 'call', assignedTo: 'user-1', subject: 'Intro call', parentId: null, comments: '', when: new Date(), callResult: null, durationMinutes: null, followUp: null, whoId: null, related: null });
    expect(component.activities.map(a => a.subject)).toEqual(['Intro call']);
  });
});
