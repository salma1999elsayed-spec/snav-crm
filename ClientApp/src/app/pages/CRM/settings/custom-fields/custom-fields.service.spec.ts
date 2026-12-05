import { TestBed } from '@angular/core/testing';
import { HTTP_INTERCEPTORS, HttpErrorResponse, provideHttpClient, withInterceptorsFromDi } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { provideRouter } from '@angular/router';
import { firstValueFrom } from 'rxjs';
import {
    CustomFieldDefinition, CustomFieldsService, customFieldErrorMessage, customFieldsUrl, keyFromLabel, optionsError,
    parseOptions,
} from './custom-fields.service';
import { AuthInterceptor } from '../../../../core/interceptor/auth.interceptor';
import { AuthSessionStore } from '../../../../core/auth/auth-session.store';
import { TEST_TENANT, staffToken } from '../../../../core/auth/auth.testing';

const FIELD: CustomFieldDefinition = {
    id: 'f1', entityType: 'Account', key: 'tier', label: 'Tier', type: 'Picklist', options: ['Gold', 'Silver'],
    isRequired: false, sortOrder: 0, isActive: true, helpText: null, createdAt: '2026-11-28T10:00:00Z', lastModified: null,
};
const problem = (status: number, body: object | null = null) => new HttpErrorResponse({ status, error: body });

describe('CustomFieldsService', () => {
    let service: CustomFieldsService;
    let http: HttpTestingController;
    let store: AuthSessionStore;

    beforeEach(() => {
        TestBed.configureTestingModule({
            providers: [
                provideHttpClient(withInterceptorsFromDi()),
                { provide: HTTP_INTERCEPTORS, useClass: AuthInterceptor, multi: true },
                provideHttpClientTesting(),
                provideRouter([]),
            ],
        });
        service = TestBed.inject(CustomFieldsService);
        http = TestBed.inject(HttpTestingController);
        store = TestBed.inject(AuthSessionStore);
        store.set(staffToken({ role: 'CRM.Admin' }));
    });
    afterEach(() => {
        http.verify();
        store.clear();
    });

    const inTenant = (path = '') => customFieldsUrl(path).replace('__tenant__', TEST_TENANT);

    it('lists one record type, inactive fields included, from api/{tenant}/CRM/CustomFieldDefinitions/v1', async () => {
        const done = firstValueFrom(service.list('Account'));
        const request = http.expectOne(r => r.url === inTenant());
        expect(request.request.method).toBe('GET');
        expect(request.request.headers.get('Authorization')).toBe(`Bearer ${store.accessToken}`);
        expect(request.request.params.get('entityType')).toBe('Account');
        expect(request.request.params.get('includeInactive')).toBe('true');
        request.flush([FIELD]);
        expect(await done).toEqual([FIELD]);
    });

    it('creates with POST, updates with PUT …/{id} and deletes with DELETE …/{id}', async () => {
        const created = firstValueFrom(service.create({ entityType: 'Lead', key: 'note', label: 'Note', type: 'Text' }));
        const post = http.expectOne(r => r.url === inTenant());
        expect(post.request.method).toBe('POST');
        expect(post.request.body).toEqual({ entityType: 'Lead', key: 'note', label: 'Note', type: 'Text' });
        post.flush({ ...FIELD, id: 'f2' });
        expect((await created).id).toBe('f2');

        const updated = firstValueFrom(service.update('f1', { sortOrder: 3 }));
        const put = http.expectOne(r => r.url === inTenant('f1'));
        expect(put.request.method).toBe('PUT');
        expect(put.request.body).toEqual({ sortOrder: 3 }); // only what changes: the rest stays
        put.flush({ ...FIELD, sortOrder: 3 });
        expect((await updated).sortOrder).toBe(3);

        const removed = firstValueFrom(service.remove('f1'));
        const del = http.expectOne(r => r.url === inTenant('f1'));
        expect(del.request.method).toBe('DELETE');
        del.flush({ id: 'f1', outcome: 'Deactivated' });
        expect((await removed).outcome).toBe('Deactivated');
    });

    it('suggests a key from a label', () => {
        expect(keyFromLabel('Contract tier')).toBe('contract_tier');
        expect(keyFromLabel('  2nd Contact e-mail! ')).toBe('nd_contact_e_mail');
        expect(keyFromLabel('Café')).toBe('cafe');
        expect(keyFromLabel('عميل')).toBe('');
        expect(keyFromLabel('x'.repeat(80)).length).toBe(50);
    });

    it('reads picklist options one per line and checks them as the API does', () => {
        expect(parseOptions(' Gold \n\nSilver\r\n  \nBronze')).toEqual(['Gold', 'Silver', 'Bronze']);
        expect(optionsError(['Gold', 'Silver'])).toBeNull();
        expect(optionsError([])).toContain('at least one option');
        expect(optionsError(['Gold', 'gold'])).toContain('twice');
        expect(optionsError(['x'.repeat(101)])).toContain('at most 100 characters');
        expect(optionsError(Array.from({ length: 101 }, (_, i) => `o${i}`))).toContain('At most 100 options');
        expect(optionsError(Array.from({ length: 100 }, (_, i) => `o${i}`))).toBeNull();
    });

    it('says why a call failed: key taken, limit reached, validation, rights, gone, offline', () => {
        expect(customFieldErrorMessage(problem(409, { title: 'KeyTaken', detail: "Account already has a custom field with key 'tier' (inactive ones included)." })))
            .toBe("Account already has a custom field with key 'tier' (inactive ones included).");
        expect(customFieldErrorMessage(problem(409, { title: 'LimitReached', detail: 'Account already has 50 active custom fields; the most is 50. Deactivate one first.' })))
            .toContain('Deactivate one first');
        expect(customFieldErrorMessage(problem(409, { title: 'LimitReached' }))).toContain('Deactivate one first');
        expect(customFieldErrorMessage(problem(400, { errors: { options: ['Options must be different from each other.'], key: ['Key cannot be changed.'] } })))
            .toBe('Options must be different from each other. Key cannot be changed.');
        expect(customFieldErrorMessage(problem(400))).toContain('not valid');
        expect(customFieldErrorMessage(problem(401))).toContain('Sign in again');
        expect(customFieldErrorMessage(problem(403))).toBe('Only workspace administrators can manage custom fields.');
        expect(customFieldErrorMessage(problem(404))).toContain('no longer exists');
        expect(customFieldErrorMessage(problem(0))).toContain('cannot be reached');
        expect(customFieldErrorMessage(problem(500), 'save the field')).toBe('Could not save the field. Try again in a moment.');
    });
});
