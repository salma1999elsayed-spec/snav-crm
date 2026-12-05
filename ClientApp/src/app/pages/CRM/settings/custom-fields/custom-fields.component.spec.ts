import { ComponentFixture, TestBed } from '@angular/core/testing';
import { HttpErrorResponse } from '@angular/common/http';
import { provideNoopAnimations } from '@angular/platform-browser/animations';
import { Observable, Subject, delay, of, throwError } from 'rxjs';
import { CustomFieldsComponent, emptyCustomFieldForm, formErrors } from './custom-fields.component';
import { CustomFieldDefinition, CustomFieldEntityType, CustomFieldsService } from './custom-fields.service';
import { SETTINGS_ROUTES } from '../settings.module';
import { adminGuard } from '../../../../core/guard/auth.guard';

const field = (over: Partial<CustomFieldDefinition>): CustomFieldDefinition => ({
    id: 'f', entityType: 'Lead', key: 'k', label: 'K', type: 'Text', options: [], isRequired: false, sortOrder: 0,
    isActive: true, helpText: null, createdAt: '2026-11-28T10:00:00Z', lastModified: null, ...over,
});
const TIER = field({ id: 'tier', key: 'tier', label: 'Tier', type: 'Picklist', options: ['Gold', 'Silver'], sortOrder: 1 });
const BUDGET = field({ id: 'budget', key: 'budget', label: 'Budget', type: 'Number', isRequired: true, sortOrder: 0, helpText: 'In SAR' });
const OLD = field({ id: 'old', key: 'old_note', label: 'Old note', type: 'LongText', isActive: false, sortOrder: 2 });
const problem = (status: number, body: object | null = null) => new HttpErrorResponse({ status, error: body });

describe('CustomFieldsComponent (/crm/settings/custom-fields)', () => {
    let fixture: ComponentFixture<CustomFieldsComponent>;
    let component: CustomFieldsComponent;
    let service: jasmine.SpyObj<CustomFieldsService>;
    let element: HTMLElement;
    /** What list() answers, per record type. */
    let lists: Partial<Record<CustomFieldEntityType, CustomFieldDefinition[]>>;

    async function create(): Promise<void> {
        fixture = TestBed.createComponent(CustomFieldsComponent);
        component = fixture.componentInstance;
        element = fixture.nativeElement;
        await settle();
    }

    async function settle(): Promise<void> {
        for (let i = 0; i < 2; i++) {
            fixture.detectChanges();
            await fixture.whenStable();
            await new Promise(resolve => setTimeout(resolve)); // answers to calls made from the test, outside the Angular zone
        }
        fixture.detectChanges();
    }

    const later = <T>(value: T): Observable<T> => of(value).pipe(delay(0)); // answers later, as HTTP does
    const rows = () => Array.from(element.querySelectorAll('[data-test=field-row]'));
    const labels = () => rows().map(r => r.querySelector('[data-test=label]')!.textContent!.trim());
    const text = (selector: string, root: ParentNode = element) => root.querySelector(selector)?.textContent?.replace(/\s+/g, ' ').trim() ?? '';
    const click = (selector: string, root: ParentNode = element) => {
        const target = root.querySelector(selector) as HTMLElement;
        (target.querySelector('button') ?? target).click();
    };
    const type = (selector: string, value: string) => {
        const input = element.querySelector(selector) as HTMLInputElement | HTMLTextAreaElement;
        input.value = value;
        input.dispatchEvent(new Event('input'));
    };

    beforeEach(() => {
        lists = { Lead: [TIER, OLD, BUDGET] };
        service = jasmine.createSpyObj<CustomFieldsService>('CustomFieldsService', ['list', 'create', 'update', 'remove']);
        service.list.and.callFake(type => later(lists[type] ?? []));
        TestBed.configureTestingModule({
            imports: [CustomFieldsComponent],
            providers: [provideNoopAnimations(), { provide: CustomFieldsService, useValue: service }],
        });
    });

    it('lists the lead fields in display order with type, required flag, options and state', async () => {
        await create();
        expect(service.list).toHaveBeenCalledOnceWith('Lead');
        expect(labels()).toEqual(['Budget', 'Tier', 'Old note']);
        const [budget, tier, old] = rows();
        expect(text('[data-test=type]', budget)).toBe('Number');
        expect(text('[data-test=required]', budget)).toBe('Required');
        expect(budget.textContent).toContain('budget');
        expect(budget.textContent).toContain('In SAR');
        expect(Array.from(tier.querySelectorAll('.cf-chip')).map(c => c.textContent)).toEqual(['Gold', 'Silver']);
        expect(text('[data-test=required]', tier)).toBe('Optional');
        expect(text('[data-test=state]', tier)).toBe('Active');
        expect(text('[data-test=type]', old)).toBe('Long text');
        expect(text('[data-test=state]', old)).toBe('Inactive');
        expect(element.querySelector('[data-test=tab-Lead]')!.getAttribute('aria-selected')).toBe('true');
    });

    it('switches record types with the tabs, and shows when one has no fields', async () => {
        lists.Account = [field({ id: 'a1', entityType: 'Account', label: 'Seats', type: 'Number' })];
        await create();

        click('[data-test=tab-Account]');
        await settle();
        expect(service.list).toHaveBeenCalledWith('Account');
        expect(component.entityType).toBe('Account');
        expect(labels()).toEqual(['Seats']);
        expect(element.querySelector('[data-test=tab-Account]')!.getAttribute('aria-selected')).toBe('true');
        expect(element.querySelector('[data-test=tab-Lead]')!.getAttribute('aria-selected')).toBe('false');

        click('[data-test=tab-Opportunity]');
        await settle();
        expect(rows().length).toBe(0);
        expect(text('[data-test=empty]')).toBe('Opportunity has no custom fields yet.');
    });

    it('keeps only the latest record type\'s answer when tabs change quickly', async () => {
        await create();
        const slow = new Subject<CustomFieldDefinition[]>();
        service.list.and.returnValues(slow, later([field({ id: 'c1', entityType: 'Contact', label: 'Hobby' })]));
        component.selectEntityType('Account');
        component.selectEntityType('Contact');
        slow.next([field({ id: 'late', label: 'Late' })]);
        await settle();
        expect(labels()).toEqual(['Hobby']);
        expect(slow.observed).toBeFalse();
    });

    it('creates a picklist field on the selected record type, the key following the label', async () => {
        await create();
        click('[data-test=tab-Account]');
        await settle();
        service.create.and.returnValue(later(field({ id: 'n', entityType: 'Account', label: 'Contract tier' })));

        click('[data-test=new]');
        await settle();
        type('[data-test=form-label]', 'Contract tier');
        await settle();
        expect(component.form.key).toBe('contract_tier');
        component.form.type = 'Picklist';
        await settle();
        type('[data-test=form-options]', 'Gold\n Silver \n\nBronze');
        component.form.isRequired = true;
        type('[data-test=form-help]', '  Agreed at signing  ');
        await settle();
        expect(text('.cf-form')).toContain('3 options');

        click('[data-test=save]');
        await settle();
        expect(service.create).toHaveBeenCalledOnceWith({
            entityType: 'Account', key: 'contract_tier', label: 'Contract tier', type: 'Picklist',
            options: ['Gold', 'Silver', 'Bronze'], isRequired: true, helpText: 'Agreed at signing',
        });
        expect(component.dialogVisible).toBeFalse();
        expect(text('[data-test=status]')).toBe('Contract tier was created.');
        expect(service.list).toHaveBeenCalledTimes(3); // Lead, Account, Account again
    });

    it('keeps a key the admin typed when the label changes afterwards', async () => {
        await create();
        component.openCreate();
        await settle();
        type('[data-test=form-key]', 'my_key');
        type('[data-test=form-label]', 'Something else');
        await settle();
        expect(component.form.key).toBe('my_key');
    });

    it('checks the form before saving: label, key, picklist options, help text', async () => {
        await create();
        component.openCreate();
        component.form = { ...emptyCustomFieldForm(), label: ' ', key: '9bad', type: 'Picklist', optionsText: 'Gold\ngold' };
        await settle();
        click('[data-test=save]');
        await settle();

        expect(service.create).not.toHaveBeenCalled();
        expect(text('[data-test=error-label]')).toBe('Label is required.');
        expect(text('[data-test=error-key]')).toContain('starting with a letter');
        expect(text('[data-test=error-options]')).toContain('twice');

        expect(formErrors({ ...emptyCustomFieldForm(), label: 'L', key: 'ok', type: 'Picklist', optionsText: '\n \n' }, true).options)
            .toContain('at least one option');
        expect(formErrors({ ...emptyCustomFieldForm(), label: 'L', key: 'ok', type: 'Picklist',
            optionsText: Array.from({ length: 101 }, (_, i) => `o${i}`).join('\n') }, true).options).toContain('At most 100 options');
        expect(formErrors({ ...emptyCustomFieldForm(), label: 'L', key: 'ok', helpText: 'x'.repeat(251) }, true).helpText).toContain('250');
        expect(formErrors({ ...emptyCustomFieldForm(), label: 'L', key: 'ok', type: 'Text', optionsText: 'ignored\nignored' }, true)).toEqual({});
        expect(formErrors({ ...emptyCustomFieldForm(), label: 'L', key: 'NOT checked on edit' }, false)).toEqual({});
    });

    it('says why the API refused a new field (key taken, limit reached) and keeps the dialog open', async () => {
        await create();
        component.openCreate();
        component.form = { ...emptyCustomFieldForm(), label: 'Tier', key: 'tier' };
        service.create.and.returnValue(throwError(() => problem(409, { title: 'KeyTaken',
            detail: "Lead already has a custom field with key 'tier' (inactive ones included)." })));
        await settle();
        click('[data-test=save]');
        await settle();
        expect(text('[data-test=dialog-error]')).toBe("Lead already has a custom field with key 'tier' (inactive ones included).");
        expect(component.dialogVisible).toBeTrue();
        expect(component.saving).toBeFalse();

        service.create.and.returnValue(throwError(() => problem(409, { title: 'LimitReached',
            detail: 'Lead already has 50 active custom fields; the most is 50. Deactivate one first.' })));
        click('[data-test=save]');
        await settle();
        expect(text('[data-test=dialog-error]')).toContain('Deactivate one first');
    });

    it('edits a field: key and type cannot change, options can, help text can be cleared', async () => {
        await create();
        service.update.and.returnValue(later({ ...TIER, label: 'Customer tier' }));

        click('[data-test=edit]', rows()[1]); // Tier
        await settle();
        const key = element.querySelector('[data-test=form-key]') as HTMLInputElement;
        expect(key.value).toBe('tier');
        expect(key.disabled).toBeTrue();
        expect(element.querySelector('[data-test=form-type] .p-dropdown')!.classList).toContain('p-disabled');
        expect((element.querySelector('[data-test=form-options]') as HTMLTextAreaElement).value).toBe('Gold\nSilver');
        expect(text('.cf-form')).toContain('does not change values already saved');

        type('[data-test=form-label]', 'Customer tier');
        type('[data-test=form-options]', 'Gold\nSilver\nPlatinum');
        await settle();
        expect(component.form.key).toBe('tier'); // the label does not move the key of a field that exists
        click('[data-test=save]');
        await settle();

        expect(service.update).toHaveBeenCalledOnceWith('tier', {
            label: 'Customer tier', isRequired: false, helpText: '', options: ['Gold', 'Silver', 'Platinum'],
        });
        const body = service.update.calls.mostRecent().args[1] as Record<string, unknown>;
        expect(Object.keys(body)).not.toContain('key');
        expect(Object.keys(body)).not.toContain('type');
        expect(text('[data-test=status]')).toBe('Customer tier was saved.');
    });

    it('sends no options when editing a field that is not a picklist', async () => {
        await create();
        service.update.and.returnValue(later(BUDGET));
        component.openEdit(BUDGET);
        await settle();
        expect(element.querySelector('[data-test=form-options]')).toBeNull();
        click('[data-test=save]');
        await settle();
        expect(service.update).toHaveBeenCalledOnceWith('budget', { label: 'Budget', isRequired: true, helpText: 'In SAR' });
    });

    it('shows the API\'s validation reasons when an edit is refused', async () => {
        await create();
        service.update.and.returnValue(throwError(() => problem(400, { errors: { options: ['Options must be different from each other.'] } })));
        component.openEdit(TIER);
        await settle();
        click('[data-test=save]');
        await settle();
        expect(text('[data-test=dialog-error]')).toBe('Options must be different from each other.');
    });

    it('moves a field up or down and saves the new order of the fields that moved', async () => {
        await create(); // Budget 0, Tier 1, Old note 2
        service.update.and.callFake((id, body) => later({ ...[TIER, OLD, BUDGET].find(f => f.id === id)!, ...body }));

        expect((element.querySelector('[data-test=up] button') as HTMLButtonElement).disabled).toBeTrue();   // first
        expect((rows()[2].querySelector('[data-test=down] button') as HTMLButtonElement).disabled).toBeTrue(); // last

        click('[data-test=down]', rows()[1]); // Tier below Old note
        expect(labels()).toEqual(['Budget', 'Tier', 'Old note']); // not rendered yet
        fixture.detectChanges();
        expect(labels()).toEqual(['Budget', 'Old note', 'Tier']); // shown at once
        expect(service.update.calls.allArgs()).toEqual([['old', { sortOrder: 1 }], ['tier', { sortOrder: 2 }]]);
        lists.Lead = [BUDGET, { ...OLD, sortOrder: 1 }, { ...TIER, sortOrder: 2 }];
        await settle();
        expect(service.list).toHaveBeenCalledTimes(2); // read again once saved
        expect(labels()).toEqual(['Budget', 'Old note', 'Tier']);
    });

    it('renumbers fields that share an order when one is moved', async () => {
        lists.Lead = [field({ id: 'a', label: 'A', sortOrder: 5 }), field({ id: 'b', label: 'B', sortOrder: 5 }), field({ id: 'c', label: 'C', sortOrder: 5 })];
        await create();
        service.update.and.returnValue(later(field({})));
        component.move(2, -1);
        expect(service.update.calls.allArgs()).toEqual([['a', { sortOrder: 0 }], ['c', { sortOrder: 1 }], ['b', { sortOrder: 2 }]]);
    });

    it('says so when the new order could not be saved, and shows what was saved', async () => {
        await create();
        service.update.and.returnValue(throwError(() => problem(403)));
        component.move(0, 1);
        await settle();
        expect(text('[data-test=status]')).toBe('Only workspace administrators can manage custom fields.');
        expect(component.busy).toBeFalse();
        expect(labels()).toEqual(['Budget', 'Tier', 'Old note']); // read again
    });

    it('deactivates and activates a field; a full record type refuses activation', async () => {
        await create();
        service.update.and.returnValue(later({ ...TIER, isActive: false }));
        click('[data-test=toggle]', rows()[1]); // Tier, active
        await settle();
        expect(service.update).toHaveBeenCalledOnceWith('tier', { isActive: false });
        expect(text('[data-test=status]')).toBe('Tier was deactivated. Its values are kept.');

        service.update.and.returnValue(later({ ...OLD, isActive: true }));
        click('[data-test=toggle]', rows()[2]); // Old note, inactive
        await settle();
        expect(service.update).toHaveBeenCalledWith('old', { isActive: true });
        expect(text('[data-test=status]')).toBe('Old note is active again.');

        service.update.and.returnValue(throwError(() => problem(409, { title: 'LimitReached',
            detail: 'Lead already has 50 active custom fields; the most is 50. Deactivate one first.' })));
        component.setActive(OLD, true);
        await settle();
        expect(text('[data-test=status]')).toBe('Lead already has 50 active custom fields; the most is 50. Deactivate one first.');
    });

    it('deletes an unused field after confirming', async () => {
        await create();
        service.remove.and.returnValue(later({ id: 'tier', outcome: 'Deleted' as const }));
        click('[data-test=delete]', rows()[1]);
        await settle();
        expect(text('[data-test=delete-text]')).toContain('Delete Tier?');
        expect(text('[data-test=delete-text]')).toContain('deactivated instead');
        expect(service.remove).not.toHaveBeenCalled();

        lists.Lead = [BUDGET, OLD];
        click('[data-test=delete-confirm]');
        await settle();
        expect(service.remove).toHaveBeenCalledOnceWith('tier');
        expect(component.deleteTarget).toBeNull();
        expect(text('[data-test=status]')).toBe('Tier was deleted.');
        expect(labels()).toEqual(['Budget', 'Old note']);
    });

    it('says a field with values was deactivated instead of deleted', async () => {
        await create();
        service.remove.and.returnValue(later({ id: 'tier', outcome: 'Deactivated' as const }));
        component.askDelete(TIER);
        await settle();
        click('[data-test=delete-confirm]');
        await settle();
        expect(text('[data-test=status]')).toBe('Tier has values on records, so it was deactivated instead of deleted. Its values are kept.');
    });

    it('cancels a delete, and keeps the dialog open with the reason when one fails', async () => {
        await create();
        component.askDelete(TIER);
        await settle();
        click('[data-test=delete-cancel]');
        await settle();
        expect(component.deleteTarget).toBeNull();
        expect(service.remove).not.toHaveBeenCalled();

        service.remove.and.returnValue(throwError(() => problem(404, { title: 'NotFound' })));
        component.askDelete(TIER);
        await settle();
        click('[data-test=delete-confirm]');
        await settle();
        expect(text('[data-test=delete-error]')).toContain('no longer exists');
        expect(component.deleteTarget).toBe(TIER);
    });

    it('says why the fields could not be read', async () => {
        service.list.and.returnValue(throwError(() => problem(403)));
        await create();
        expect(text('[data-test=load-error]')).toBe('Only workspace administrators can manage custom fields.');
        expect(rows().length).toBe(0);
        expect((element.querySelector('[data-test=new] button') as HTMLButtonElement).disabled).toBeTrue();
    });

    it('is reached at settings/custom-fields behind adminGuard', () => {
        const route = SETTINGS_ROUTES.find(r => r.path === 'custom-fields')!;
        expect(route.canActivate).toEqual([adminGuard]);
        expect(route.data).toEqual({ breadcrumb: 'Custom fields' });
        expect(route.loadComponent).toBeDefined();
    });
});
