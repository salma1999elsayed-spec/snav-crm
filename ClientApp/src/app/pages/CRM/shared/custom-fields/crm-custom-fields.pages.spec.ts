import { Type } from '@angular/core';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { provideHttpClient } from '@angular/common/http';
import { provideHttpClientTesting } from '@angular/common/http/testing';
import { provideNoopAnimations } from '@angular/platform-browser/animations';
import { By } from '@angular/platform-browser';
import { provideRouter } from '@angular/router';
import { ConfirmationService, MessageService } from 'primeng/api';
import { delay, of } from 'rxjs';
import { provideAllPermissions } from '../../permission/permission.testing';
import { CrmCustomFieldsComponent } from './crm-custom-fields.component';
import { CustomFieldRecordType, CustomFieldValuesService, CustomFieldView } from './custom-field-values.service';
import { AccountDetailComponent } from '../../accounts/account-detail/account-detail.component';
import { ContactDetailComponent } from '../../contacts/contact-detail/contact-detail.component';
import { LeadDetailComponent } from '../../leads/lead-detail/lead-detail.component';
import { OpportunityDetailComponent } from '../../opportunities/opportunity-detail/opportunity-detail.component';

const ID = '0c0c0c0c-1d1d-4e2e-8f3f-404040404040';
const FIELD: CustomFieldView = { key: 'tier', label: 'Tier', type: 'Picklist', options: ['Gold'], isRequired: false, helpText: null, sortOrder: 0, value: 'Gold' };

type Page = Record<string, any>;
/** Each detail page, the property holding its record id, the record type it passes, and how it shows a record read. */
const PAGES: { name: string; page: Type<unknown>; idProperty: string; type: CustomFieldRecordType; ready: (page: Page) => void }[] = [
    { name: 'Lead', page: LeadDetailComponent, idProperty: 'leadId', type: 'Lead', ready: p => { p['loadState'] = 'ready'; } },
    { name: 'Contact', page: ContactDetailComponent, idProperty: 'contactId', type: 'Contact', ready: p => { p['loadState'] = 'ready'; } },
    { name: 'Account', page: AccountDetailComponent, idProperty: 'accountId', type: 'Account', ready: p => { p['loadState'] = 'ready'; } },
    { name: 'Opportunity', page: OpportunityDetailComponent, idProperty: 'oppId', type: 'Opportunity',
        ready: p => { p['opp'] = { id: ID, name: 'Deal', accountName: 'Veynor', stage: 'Propose', closeDate: '2026-12-14',
            ownerAlias: 'Dev Manager', amount: 500, probability: 60, createdDate: new Date() }; } },
];

/** Waits for the custom fields' answer (the page's other calls are left to HttpTestingController) and renders it. */
async function answered(fixture: ComponentFixture<unknown>): Promise<void> {
    await new Promise(resolve => setTimeout(resolve));
    fixture.detectChanges();
}

describe('<crm-custom-fields> on the detail pages', () => {
    let service: jasmine.SpyObj<CustomFieldValuesService>;

    for (const { name, page, idProperty, type, ready } of PAGES) {
        describe(`${name} detail`, () => {
            async function open(fields: CustomFieldView[]) {
                service = jasmine.createSpyObj<CustomFieldValuesService>('CustomFieldValuesService', ['get', 'save']);
                service.get.and.returnValue(of(fields).pipe(delay(0))); // answers later, as HTTP does
                await TestBed.configureTestingModule({
                    imports: [page],
                    providers: [
                        provideHttpClient(), provideHttpClientTesting(), provideNoopAnimations(), provideRouter([]),
                        MessageService, ConfirmationService, provideAllPermissions(),                        { provide: CustomFieldValuesService, useValue: service },
                    ],
                }).compileComponents();
                const fixture = TestBed.createComponent(page);
                fixture.detectChanges();
                const instance = fixture.componentInstance as Page;
                instance[idProperty] = ID;
                ready(instance);
                fixture.detectChanges();
                await answered(fixture);
                const debug = fixture.debugElement.query(By.directive(CrmCustomFieldsComponent));
                return {
                    fixture,
                    fields: debug?.componentInstance as CrmCustomFieldsComponent | undefined,
                    card: (fixture.nativeElement as HTMLElement).querySelector('[data-test=custom-fields-card]') as HTMLElement | null,
                };
            }

            it(`shows the ${type}'s custom fields in their own card`, async () => {
                const { fields, card } = await open([FIELD]);
                expect(fields).toBeDefined();
                expect(fields!.entityType).toBe(type);
                expect(fields!.recordId).toBe(ID);
                expect(service.get).toHaveBeenCalledWith(type, ID);
                expect(card).not.toBeNull();
                expect(card!.style.display).toBe('');
                expect(card!.textContent).toContain('Tier');
                expect(card!.textContent).toContain('Gold');
            });

            it('hides the card while there are no active fields', async () => {
                const { card } = await open([]);
                expect(card!.style.display).toBe('none');
            });
        });
    }

    it('makes a converted lead\'s custom fields read-only', async () => {
        service = jasmine.createSpyObj<CustomFieldValuesService>('CustomFieldValuesService', ['get', 'save']);
        service.get.and.returnValue(of([FIELD]).pipe(delay(0)));
        await TestBed.configureTestingModule({
            imports: [LeadDetailComponent],
            providers: [
                provideHttpClient(), provideHttpClientTesting(), provideNoopAnimations(), provideRouter([]),
                MessageService, ConfirmationService, provideAllPermissions(),                { provide: CustomFieldValuesService, useValue: service },
            ],
        }).compileComponents();
        const fixture = TestBed.createComponent(LeadDetailComponent);
        fixture.detectChanges();
        fixture.componentInstance.leadId = ID;
        (fixture.componentInstance as Page)['loadState'] = 'ready';
        fixture.detectChanges();
        await answered(fixture);
        const fields = fixture.debugElement.query(By.directive(CrmCustomFieldsComponent)).componentInstance as CrmCustomFieldsComponent;
        expect(fields.readOnly).toBeFalse();
        expect((fixture.nativeElement as HTMLElement).querySelector('[data-test=cf-edit]')).not.toBeNull();

        fixture.componentInstance.leadData = { ...fixture.componentInstance.leadData, isConverted: true };
        fixture.detectChanges();
        expect(fields.readOnly).toBeTrue();
        expect((fixture.nativeElement as HTMLElement).querySelector('[data-test=cf-edit]')).toBeNull();
    });
});
