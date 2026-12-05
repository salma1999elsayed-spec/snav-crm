import { TestBed } from '@angular/core/testing';
import { HTTP_INTERCEPTORS, HttpErrorResponse, provideHttpClient, withInterceptorsFromDi } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { provideRouter } from '@angular/router';
import { firstValueFrom } from 'rxjs';
import {
    CustomFieldValuesService, CustomFieldView, customFieldValuesErrorMessage, customFieldValuesUrl, fieldErrorsOf,
} from './custom-field-values.service';
import { AuthInterceptor } from '../../../../core/interceptor/auth.interceptor';
import { AuthSessionStore } from '../../../../core/auth/auth-session.store';
import { TEST_TENANT, staffToken } from '../../../../core/auth/auth.testing';

const ID = '11111111-2222-4333-8444-555555555555';
const FIELD: CustomFieldView = { key: 'tier', label: 'Tier', type: 'Picklist', options: ['Gold'], isRequired: false, helpText: null, sortOrder: 0, value: 'Gold' };
const problem = (status: number, body: object | null = null) => new HttpErrorResponse({ status, error: body });

describe('CustomFieldValuesService', () => {
    let service: CustomFieldValuesService;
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
        service = TestBed.inject(CustomFieldValuesService);
        http = TestBed.inject(HttpTestingController);
        store = TestBed.inject(AuthSessionStore);
        store.set(staffToken());
    });
    afterEach(() => {
        http.verify();
        store.clear();
    });

    it('uses the API\'s record routes (Opportunitys included) under the tenant', () => {
        expect(customFieldValuesUrl('Lead', ID)).toMatch(new RegExp(`/CRM/Leads/v1/${ID}/custom-fields$`));
        expect(customFieldValuesUrl('Contact', ID)).toMatch(/\/CRM\/Contacts\/v1\/[^/]+\/custom-fields$/);
        expect(customFieldValuesUrl('Account', ID)).toMatch(/\/CRM\/Accounts\/v1\/[^/]+\/custom-fields$/);
        expect(customFieldValuesUrl('Opportunity', ID)).toMatch(/\/CRM\/Opportunitys\/v1\/[^/]+\/custom-fields$/);
    });

    it('reads with GET and saves with PUT { values }', async () => {
        const url = customFieldValuesUrl('Account', ID).replace('__tenant__', TEST_TENANT);
        const read = firstValueFrom(service.get('Account', ID));
        const get = http.expectOne(r => r.url === url);
        expect(get.request.method).toBe('GET');
        expect(get.request.headers.get('Authorization')).toBe(`Bearer ${store.accessToken}`);
        get.flush([FIELD]);
        expect(await read).toEqual([FIELD]);

        const saved = firstValueFrom(service.save('Account', ID, { tier: null, seats: 3 }));
        const put = http.expectOne(r => r.url === url);
        expect(put.request.method).toBe('PUT');
        expect(put.request.body).toEqual({ values: { tier: null, seats: 3 } });
        put.flush([{ ...FIELD, value: null }]);
        expect((await saved)[0].value).toBeNull();
    });

    it('reads the API\'s reasons per field from values.<key>', () => {
        expect(fieldErrorsOf(problem(400, { errors: { 'values.seats': ['Expected a number.'], 'values.tier': ['Not one of', 'the options.'] } })))
            .toEqual({ seats: 'Expected a number.', tier: 'Not one of the options.' });
        expect(fieldErrorsOf(problem(400, { errors: { values: ['Send { "values": … }.'] } }))).toEqual({ values: 'Send { "values": … }.' });
        expect(fieldErrorsOf(problem(404))).toEqual({});
    });

    it('says why a call failed', () => {
        expect(customFieldValuesErrorMessage(problem(400, { errors: {} }), 'save')).toContain('not valid');
        expect(customFieldValuesErrorMessage(problem(401))).toContain('Sign in again');
        expect(customFieldValuesErrorMessage(problem(403))).toContain('do not have access');
        expect(customFieldValuesErrorMessage(problem(404))).toBe('This record was not found, or it is not visible to you.');
        expect(customFieldValuesErrorMessage(problem(409, { detail: 'Changed at the same time. Reload and try again.' }), 'save'))
            .toBe('Changed at the same time. Reload and try again.');
        expect(customFieldValuesErrorMessage(problem(0))).toContain('cannot be reached');
        expect(customFieldValuesErrorMessage(problem(500), 'save')).toBe('The custom fields could not be saved. Try again in a moment.');
        expect(customFieldValuesErrorMessage(problem(500), 'read')).toBe('The custom fields could not be read. Try again in a moment.');
    });
});
