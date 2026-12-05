import { TestBed } from '@angular/core/testing';
import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';

import { MYCRM_REQUEST_FIELDS, clearedFieldsOf, mergeForUpdate, toContractPayload } from '../api/crm-api.contract';
import { CLONED_ACCOUNT_FIELDS, fromAccountDto, toAccountDto } from './account.mapper';
import { AccountsService } from './accounts.service';

describe('an account\'s currency (MyCRM\'s own field)', () => {
  it('is declared for create and update beyond the generated gateway contract, so it is sent', () => {
    expect(MYCRM_REQUEST_FIELDS['POST Accounts']).toEqual({ currencyCode: 'string' });
    expect(toContractPayload<any>('POST Accounts', { name: 'Acme', currencyCode: 'SAR' }).currencyCode).toBe('SAR');
    expect(mergeForUpdate('PUT Accounts', { id: 'a1', name: 'Acme', currencyCode: 'USD' }, { currencyCode: 'SAR' })['currencyCode']).toBe('SAR');
  });

  it('is named among the cleared fields when the user empties it, so the server does not keep the old one', () => {
    expect(clearedFieldsOf('PUT Accounts', { id: 'a1', currencyCode: 'USD' }, { currencyCode: '' })).toContain('currencyCode');
    expect(clearedFieldsOf('PUT Accounts', { id: 'a1', currencyCode: null }, { currencyCode: '' })).not.toContain('currencyCode');
  });

  it('goes from the form to the server and back, and Clone copies it', () => {
    expect(toAccountDto({ name: 'Acme', currencyCode: 'EGP' }).currencyCode).toBe('EGP');
    expect(fromAccountDto({ id: 'a1', name: 'Acme', currencyCode: 'EGP' }).currencyCode).toBe('EGP');
    expect(fromAccountDto({ id: 'a1', name: 'Acme' }).currencyCode).toBeUndefined();
    expect(CLONED_ACCOUNT_FIELDS).toContain('currencyCode');
  });

  describe('the choices', () => {
    let http: HttpTestingController;
    let service: AccountsService;

    beforeEach(() => {
      TestBed.configureTestingModule({ providers: [provideHttpClient(), provideHttpClientTesting()] });
      http = TestBed.inject(HttpTestingController);
      service = TestBed.inject(AccountsService);
    });
    afterEach(() => http.verify());

    it('are the workspace\'s active currencies (Currencies/v1/all), by code', () => {
      let options: any[] = [];
      service.currencies().subscribe(o => options = o);
      const req = http.expectOne(r => r.method === 'POST' && r.url.endsWith('/Currencies/v1/all'));
      req.flush([
        { id: '1', code: 'SAR', name: 'Saudi Riyal', isActive: true },
        { id: '2', code: 'USD', name: '', isActive: true },
        { id: '3', code: 'OLD', name: 'Retired', isActive: false },
      ]);
      expect(options).toEqual([{ label: 'SAR — Saudi Riyal', value: 'SAR' }, { label: 'USD', value: 'USD' }]);
    });

    it('are none, quietly, when the list cannot be read', () => {
      let options: any[] | null = null;
      service.currencies().subscribe(o => options = o);
      http.expectOne(r => r.url.endsWith('/Currencies/v1/all')).flush(null, { status: 500, statusText: 'Server Error' });
      expect(options!).toEqual([]);
    });
  });
});
