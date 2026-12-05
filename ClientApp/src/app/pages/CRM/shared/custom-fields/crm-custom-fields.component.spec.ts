import { Component, ViewChild } from '@angular/core';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { HttpErrorResponse } from '@angular/common/http';
import { Observable, delay, of, switchMap, throwError, timer } from 'rxjs';
import { CrmCustomFieldsComponent, displayValue, parseDraft } from './crm-custom-fields.component';
import { CustomFieldRecordType, CustomFieldValuesService, CustomFieldView } from './custom-field-values.service';

const ID = '11111111-2222-4333-8444-555555555555';
const OTHER = '99999999-2222-4333-8444-555555555555';
const f = (over: Partial<CustomFieldView>): CustomFieldView =>
    ({ key: 'k', label: 'K', type: 'Text', options: [], isRequired: false, helpText: null, sortOrder: 0, value: null, ...over });
const FIELDS: CustomFieldView[] = [
    f({ key: 'code', label: 'Code', type: 'Text', value: 'A-1', helpText: 'Internal code' }),
    f({ key: 'notes', label: 'Notes', type: 'LongText', value: 'line 1\nline 2', sortOrder: 1 }),
    f({ key: 'seats', label: 'Seats', type: 'Number', value: 1234.5, isRequired: true, sortOrder: 2 }),
    f({ key: 'renewal', label: 'Renewal', type: 'Date', value: '2026-01-31', sortOrder: 3 }),
    f({ key: 'vip', label: 'VIP', type: 'Checkbox', value: true, sortOrder: 4 }),
    f({ key: 'tier', label: 'Tier', type: 'Picklist', options: ['Gold', 'Silver'], value: 'Bronze', sortOrder: 5 }),
    f({ key: 'region', label: 'Region', type: 'Picklist', options: ['North', 'South'], value: null, sortOrder: 6 }),
];
const problem = (status: number, body: object | null = null) => new HttpErrorResponse({ status, error: body });

@Component({
    standalone: true,
    imports: [CrmCustomFieldsComponent],
    template: `<div class="card" [style.display]="cf.isHidden ? 'none' : null">
        <crm-custom-fields #cf [entityType]="type" [recordId]="id" [readOnly]="readOnly"></crm-custom-fields></div>`,
})
class HostComponent {
    @ViewChild('cf') cf!: CrmCustomFieldsComponent;
    type: CustomFieldRecordType = 'Account';
    id = ID;
    readOnly = false;
}

describe('CrmCustomFieldsComponent', () => {
    let fixture: ComponentFixture<HostComponent>;
    let host: HostComponent;
    let element: HTMLElement;
    let service: jasmine.SpyObj<CustomFieldValuesService>;

    const later = <T>(value: T): Observable<T> => of(value).pipe(delay(0));
    /** Fails later, as HTTP does. */
    const failLater = (status: number) => timer(0).pipe(switchMap(() => throwError(() => problem(status))));
    async function create(): Promise<void> {
        fixture = TestBed.createComponent(HostComponent);
        host = fixture.componentInstance;
        element = fixture.nativeElement;
        await settle();
    }
    async function settle(): Promise<void> {
        for (let i = 0; i < 2; i++) {
            fixture.detectChanges();
            await fixture.whenStable();
            await new Promise(resolve => setTimeout(resolve));
        }
        fixture.detectChanges();
    }
    const text = (selector: string) => element.querySelector(selector)?.textContent?.replace(/\s+/g, ' ').trim() ?? '';
    const valueOf = (key: string) => element.querySelector(`[data-test=cf-view] [data-key=${key}] [data-test=cf-value]`)?.textContent?.trim();
    const card = () => element.querySelector('.card') as HTMLElement;
    const input = (key: string) => element.querySelector(`#ccf-${key}`) as HTMLInputElement & HTMLSelectElement & HTMLTextAreaElement;
    const set = async (key: string, value: string) => {
        const el = input(key);
        el.value = value;
        el.dispatchEvent(new Event(el.tagName === 'SELECT' ? 'change' : 'input'));
        await settle();
    };
    const click = async (selector: string) => { (element.querySelector(selector) as HTMLElement).click(); await settle(); };
    const lastSaved = () => service.save.calls.mostRecent().args[2];

    beforeEach(() => {
        service = jasmine.createSpyObj<CustomFieldValuesService>('CustomFieldValuesService', ['get', 'save']);
        service.get.and.callFake(() => later(FIELDS));
        TestBed.configureTestingModule({ imports: [HostComponent], providers: [{ provide: CustomFieldValuesService, useValue: service }] });
    });

    it('shows each type\'s value: text, long text, number, date, checkbox, picklist; a removed option and empty values', async () => {
        await create();
        expect(service.get).toHaveBeenCalledOnceWith('Account', ID);
        expect(card().style.display).toBe('');
        expect(valueOf('code')).toBe('A-1');
        expect(valueOf('notes')).toBe('line 1\nline 2');
        expect(valueOf('seats')).toBe('1,234.5');
        expect(valueOf('renewal')).toBe('Jan 31, 2026'); // no time zone shift
        expect(valueOf('vip')).toBe('Yes');
        expect(valueOf('tier')).toBe('Bronze (removed option)');
        expect(valueOf('region')).toBe('—');
        expect(text('[data-key=seats] dt')).toBe('Seats*');
        expect(element.querySelector('[data-key=code] dt')!.getAttribute('title')).toBe('Internal code');
    });

    it('hides the card while the record type has no active fields, and reads nothing for an unsaved record', async () => {
        service.get.and.returnValue(later([]));
        await create();
        expect(card().style.display).toBe('none');
        expect(host.cf.isHidden).toBeTrue();

        service.get.calls.reset();
        host.id = 'draft-1';
        await settle();
        expect(service.get).not.toHaveBeenCalled();
        expect(card().style.display).toBe('none');
    });

    it('reads again when the record changes, leaving any edit', async () => {
        await create();
        await click('[data-test=cf-edit]');
        host.id = OTHER;
        await settle();
        expect(service.get.calls.mostRecent().args).toEqual(['Account', OTHER]);
        expect(element.querySelector('[data-test=cf-form]')).toBeNull();
    });

    it('edits every type and sends only the changed keys, null to clear', async () => {
        await create();
        service.save.and.callFake((_t, _i, values) => later(FIELDS.map(x => x.key in values ? { ...x, value: values[x.key] } : x)));
        await click('[data-test=cf-edit]');
        expect(input('code').value).toBe('A-1');
        expect(input('seats').value).toBe('1234.5');
        expect(input('renewal').value).toBe('2026-01-31');
        expect(input('vip').checked).toBeTrue();
        expect(input('tier').value).toBe('Bronze');
        expect(Array.from(input('tier').options).map(o => o.textContent!.trim())).toEqual(['— None —', 'Gold', 'Silver', 'Bronze (removed option)']);
        expect(text('[data-key=code]')).toContain('Internal code');

        await set('code', '  B-2 ');
        await set('notes', '');
        await set('seats', '12.25');
        await set('renewal', '2027-02-28');
        input('vip').click();
        await settle();
        await set('region', 'South');
        await click('[data-test=cf-save]');

        expect(service.save).toHaveBeenCalledTimes(1);
        expect(service.save.calls.mostRecent().args.slice(0, 2)).toEqual(['Account', ID]);
        expect(lastSaved()).toEqual({ code: 'B-2', notes: null, seats: 12.25, renewal: '2027-02-28', vip: false, region: 'South' });
        expect(Object.keys(lastSaved())).not.toContain('tier'); // the removed option, unchanged, is not sent
        expect(text('[data-test=cf-status]')).toBe('Custom fields saved.');
        expect(element.querySelector('[data-test=cf-form]')).toBeNull();
        expect(valueOf('region')).toBe('South');
        expect(valueOf('vip')).toBe('No');
    });

    it('sends nothing when nothing changed', async () => {
        await create();
        await click('[data-test=cf-edit]');
        await set('code', 'A-1 '); // the same once trimmed
        await click('[data-test=cf-save]');
        expect(service.save).not.toHaveBeenCalled();
        expect(text('[data-test=cf-status]')).toBe('Nothing changed.');
    });

    it('checks the values before saving and sends nothing while one is not valid', async () => {
        await create();
        await click('[data-test=cf-edit]');
        await set('seats', '');        // required, has a value: cannot be cleared
        await set('code', 'x'.repeat(256));
        await click('[data-test=cf-save]');
        expect(service.save).not.toHaveBeenCalled();
        expect(text('[data-test=cf-error-seats]')).toBe('Seats is required and cannot be cleared.');
        expect(text('[data-test=cf-error-code]')).toContain('At most 255 characters');
        expect(text('[data-test=cf-status]')).toContain('Check the fields marked below');

        const seats = FIELDS[2];
        expect(parseDraft(seats, '12,5').error).toContain('Enter a number');
        expect(parseDraft(seats, '1.23456').error).toContain('4 decimal places');
        expect(parseDraft(seats, '100000000000000').error).toContain('too large');
        expect(parseDraft(seats, '-12345678901234.5678')).toEqual({ value: -12345678901234.5678 });
        const renewal = FIELDS[3];
        expect(parseDraft(renewal, '2026-02-30').error).toContain('yyyy-mm-dd');
        expect(parseDraft(renewal, '31/01/2026').error).toContain('yyyy-mm-dd');
        expect(parseDraft(renewal, '2028-02-29')).toEqual({ value: '2028-02-29' });
        expect(parseDraft(FIELDS[1], 'x'.repeat(4001)).error).toContain('At most 4000 characters');
        expect(parseDraft(FIELDS[5], 'Platinum').error).toBe('Choose one of: Gold, Silver.');
        expect(parseDraft(FIELDS[5], 'Bronze')).toEqual({ value: 'Bronze' }); // as saved, though removed
        // A required field never set may stay unset (the API's rule).
        expect(parseDraft(f({ type: 'Date', isRequired: true, value: null }), '')).toEqual({ value: null });
        expect(parseDraft(f({ type: 'Checkbox', isRequired: true, value: true }), null).error).toContain('cannot be cleared');
        expect(displayValue(f({ type: 'Checkbox', value: false }))).toBe('No');
    });

    it('shows the API\'s reasons on the fields it refused and stays in edit', async () => {
        await create();
        service.save.and.returnValue(throwError(() => problem(400, { errors: { 'values.tier': ['Not one of the options: Gold, Silver.'] } })));
        await click('[data-test=cf-edit]');
        await set('tier', 'Gold');
        await click('[data-test=cf-save]');
        expect(text('[data-test=cf-error-tier]')).toBe('Not one of the options: Gold, Silver.');
        expect(text('[data-test=cf-status]')).toBe('Some values are not valid. Check the fields marked below.');
        expect(element.querySelector('[data-test=cf-form]')).not.toBeNull();
        expect(host.cf.saving).toBeFalse();
    });

    it('says why a save failed: not visible, session ended, offline', async () => {
        await create();
        await click('[data-test=cf-edit]');
        await set('code', 'Z');
        for (const [status, message] of [
            [404, 'This record was not found, or it is not visible to you.'],
            [401, 'Your session has ended. Sign in again.'],
            [0, 'The server cannot be reached. Check your connection and try again.'],
        ] as const) {
            service.save.and.returnValue(throwError(() => problem(status)));
            await click('[data-test=cf-save]');
            expect(text('[data-test=cf-status]')).toBe(message);
            expect(element.querySelector('[data-test=cf-form]')).not.toBeNull();
        }
    });

    it('says why the fields could not be read (the card stays), and tries again', async () => {
        service.get.and.returnValue(failLater(404));
        await create();
        expect(text('[data-test=cf-load-error]')).toContain('This record was not found, or it is not visible to you.');
        expect(card().style.display).toBe('');
        expect(element.querySelector('[data-test=cf-edit]')).toBeNull();

        service.get.and.returnValue(later(FIELDS));
        await click('[data-test=cf-load-error] a');
        expect(element.querySelector('[data-test=cf-load-error]')).toBeNull();
        expect(valueOf('code')).toBe('A-1');
    });

    it('cancel drops what was typed', async () => {
        await create();
        await click('[data-test=cf-edit]');
        await set('code', 'changed');
        await click('[data-test=cf-cancel]');
        expect(valueOf('code')).toBe('A-1');
        await click('[data-test=cf-edit]');
        expect(input('code').value).toBe('A-1');
    });

    it('is read-only when asked (a converted lead): no Edit', async () => {
        await create();
        await click('[data-test=cf-edit]');
        host.readOnly = true;
        await settle();
        expect(element.querySelector('[data-test=cf-form]')).toBeNull();
        expect(element.querySelector('[data-test=cf-edit]')).toBeNull();
        expect(valueOf('code')).toBe('A-1');
    });
});
