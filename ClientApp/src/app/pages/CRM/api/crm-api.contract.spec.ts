import { HttpErrorResponse } from '@angular/common/http';
import {
  CRM_API_ROUTES,
  coerceContractValue,
  contractDeclares,
  describeApiError,
  listRoute,
  mergeForUpdate,
  pickContractChanges,
  toContractPayload,
  toPageRequest,
} from './crm-api.contract';

const GUID = '7c9e6679-7425-40de-944b-e07fc1f90ae7';
const OTHER_GUID = 'd3d3d3d3-d3d3-43d3-83d3-d3d3d3d3d3d3';

describe('CRM API contract', () => {

  describe('routes', () => {
    it('exist on the BFF for everything the app calls', () => {
      const crud = ['POST ', 'PUT ', 'GET {id}', 'DELETE {id}', 'POST page', 'POST lookup/all'];
      const needed: Record<string, string[]> = {
        Leads: [...crud, 'POST ChangeLeadState', 'POST ConvLeadToOpport'],
        Accounts: crud,
        Contacts: crud,
        Opportunitys: [...crud, 'POST ChangeOpportunityState'],
        LeadTypes: ['POST lookup/all'],
        LeadSources: ['POST lookup/all'],
        LeadStates: ['POST lookup/all'],
        OpportunityStages: ['POST lookup/all'],
        OpportunityState: ['POST lookup/all'],
        AccountTypes: ['POST lookup/all'],
        Sectors: ['POST lookup/all'],
      };
      Object.entries(needed).forEach(([entity, routes]) =>
        routes.forEach(route => expect(CRM_API_ROUTES[entity]).withContext(`${entity}: ${route}`).toContain(route)));
    });
  });

  describe('toContractPayload', () => {
    it('sends only the fields a contact request declares', () => {
      const body = toContractPayload('POST Contacts', {
        fullName: 'Dana Smith', firstName: 'Dana', lastName: 'Smith', salutation: 'Ms.', mailingCity: 'Riyadh',
        reportsTo: 'Sam', emailOptOut: false, accountId: GUID, email: 'dana@example.com',
      });
      // MyCRM's CreateContact takes the two names (MYCRM_REQUEST_FIELDS); fullName goes too. An undeclared field stays out.
      expect(body).toEqual({ fullName: 'Dana Smith', firstName: 'Dana', lastName: 'Smith', salutation: 'Ms.', accountId: GUID, email: 'dana@example.com', mailingCity: 'Riyadh' });
    });

    it('never sends null or a blank, which the protobuf setters reject', () => {
      const body = toContractPayload('POST Leads', {
        lastName: 'Lee', city: null, phone: '', note: '   ', accountId: '', leadSourceId: null,
      });
      expect(body).toEqual({ lastName: 'Lee' });
    });

    it('converts each field to its declared type', () => {
      const body = toContractPayload<any>('POST Leads', {
        numberOfEmployees: '12.6', annualRevenue: '1,250,000.50', amount: 99.5, zipPostalCode: 11564,
        phone: 555123, emailOptOut: 'true', expectedCloseDate: '2026-10-01T00:00:00Z',
      });
      expect(body).toEqual({
        numberOfEmployees: 13, annualRevenue: 1250000.5, amount: 99.5, zipPostalCode: '11564',
        phone: '555123', emailOptOut: true, expectedCloseDate: new Date('2026-10-01T00:00:00Z').toISOString(),
      });
    });

    it('drops a value that cannot be converted instead of sending it', () => {
      const body = toContractPayload('POST Leads', {
        lastName: 'Lee', numberOfEmployees: 'many', amount: 'n/a', emailOptOut: 'maybe',
        expectedCloseDate: 'soon', assignTo: 'Eng. Ahmed', leadTypeId: '1',
      });
      expect(body).toEqual({ lastName: 'Lee' });
      expect(coerceContractValue('int32', 3_000_000_000)).toBeUndefined();
    });

    it('takes the id from a lookup object for a Guid reference', () => {
      expect(toContractPayload('PUT Opportunitys', { assignTo: { id: GUID, text: 'Dana' }, accountId: ` ${OTHER_GUID} ` }))
        .toEqual({ assignTo: GUID, accountId: OTHER_GUID });
    });

    it('never sends an id that is not a Guid for a Guid reference', () => {
      expect(toContractPayload('POST Opportunitys', { description: 'Deal', accountId: 'local-accounts-abc' })).toEqual({ description: 'Deal' });
    });

    // Hand-added to the generated contract: regenerating reads a gateway that does not have it, and without it every
    // ERP customer the forms send is dropped from the request, and the account quietly stays in the CRM only.
    it('declares erpCustomer on POST Accounts and passes the object through untouched', () => {
      const erpCustomer = {
        countryId: 'SA', currencyId: 'SAR', finGroupId: 'FG', vatCodeId: 'V15', paymentTermsId: 'N30', deliveryTermsId: 'EXW', vatNo: '300000000000003',
      };
      expect(contractDeclares('POST Accounts', 'erpCustomer')).withContext('regenerated without erpCustomer? add it back').toBeTrue();
      expect(toContractPayload('POST Accounts', { name: 'Veynor', erpCustomer })).toEqual({ name: 'Veynor', erpCustomer });
      expect(contractDeclares('PUT Accounts', 'erpCustomer')).withContext('an edit never updates the ERP').toBeFalse();
    });

    it('builds the command bodies from their own contracts', () => {
      expect(toContractPayload('POST Leads/ConvLeadToOpport', {
        id: GUID, addContact: true, fullName: 'Dana', phone: null, position: undefined, leadId: GUID,
      })).toEqual({ id: GUID, addContact: true, fullName: 'Dana' });
      expect(toContractPayload('POST Opportunitys/ChangeOpportunityState', { id: GUID, stateId: OTHER_GUID, opportunityStageId: GUID }))
        .toEqual({ id: GUID, stateId: OTHER_GUID });
    });
  });

  describe('mergeForUpdate', () => {
    it('leaves an Inactive contact\'s status out of an ordinary edit, or the server refuses it for want of a reason', () => {
      const server = { id: GUID, fullName: 'Mona Adel', status: 'Inactive', statusDetails: 'Left the team', title: 'Old' };
      const merged = mergeForUpdate('PUT Contacts', server, { title: 'New' });
      expect(merged['title']).toBe('New');
      expect(merged['fullName']).withContext('other fields still come from the server').toBe('Mona Adel');
      expect('status' in merged).toBeFalse();
      expect('statusDetails' in merged).toBeFalse();
    });

    it('still sends a contact\'s status when the caller changes it', () => {
      const merged = mergeForUpdate('PUT Contacts', { id: GUID, status: 'Active' }, { status: 'Inactive', statusReason: 'Duplicate' });
      expect(merged['status']).toBe('Inactive');
      expect(merged['statusReason']).toBe('Duplicate');
    });

    const server = {
      id: GUID, description: 'Deal', note: 'Keep me', accountId: GUID, createdDate: '2026-01-01',
      opportunityStage: { id: OTHER_GUID, text: 'Qualify' }, assignTo: { id: OTHER_GUID, text: 'Dana' },
    };

    it('keeps what the caller did not change, so a partial update cannot wipe the record', () => {
      const body = toContractPayload<any>('PUT Opportunitys',
        { ...mergeForUpdate('PUT Opportunitys', server, { closedDate: '2026-09-13' }), id: GUID });
      expect(body).toEqual({
        id: GUID, description: 'Deal', note: 'Keep me', accountId: GUID, opportunityStageId: OTHER_GUID,
        assignTo: OTHER_GUID, closedDate: new Date('2026-09-13').toISOString(),
      });
    });

    it('clears a blanked field and keeps one whose new value cannot be sent', () => {
      const merged = mergeForUpdate('PUT Opportunitys', server, { note: '', assignTo: 'Eng. Ahmed' });
      expect('note' in merged).toBeFalse();
      expect(merged['assignTo']).toEqual(server.assignTo);
    });

    it('records a blank as null when picking changes, so the update clears it', () => {
      expect(pickContractChanges('PUT Contacts', { phone: '', email: undefined, salutation: 'Ms.', fullName: 'Dana' }))
        .toEqual({ phone: null, fullName: 'Dana' });
    });
  });

  describe('toPageRequest', () => {
    it('turns a PrimeNG lazy-load event into a CommonGetPageReqDto', () => {
      expect(toPageRequest('Leads', { first: 0, rows: 1000 })).toEqual({ pageIndex: 1, pageSize: 1000 });
      expect(toPageRequest('Leads', { first: 50, rows: 25, sortField: 'lastName', sortOrder: -1, globalFilter: 'acme', filters: {} }))
        .toEqual({ pageIndex: 3, pageSize: 25, search: 'acme', orders: { lastName: 1 } });
      // PrimeNG descending (-1) is the server's 1, ascending (1) its 0 (ASEC).
      expect(toPageRequest('Leads', { first: 0, rows: 10, sortField: 'lastName', sortOrder: 1 }))
        .toEqual({ pageIndex: 1, pageSize: 10, orders: { lastName: 0 } });
      expect(toPageRequest('Leads', { first: 0, rows: 10 }, 0)).toEqual({ pageIndex: 0, pageSize: 10 });
    });

    it('passes the platform grid request through without keys the contract does not declare', () => {
      expect(toPageRequest('Accounts', { pageIndex: 2, pageSize: 10, search: '', orders: {}, filters: {}, first: 10 }))
        .toEqual({ pageIndex: 2, pageSize: 10 });
    });
  });

  describe('errors', () => {
    it('describes a validation failure by its field messages', () => {
      const error = new HttpErrorResponse({ status: 400, error: { errors: { LastName: ["'Last Name' must not be empty."] } } });
      expect(describeApiError(error)).toBe("400: 'Last Name' must not be empty.");
    });

    it('says the server could not be reached when no answer came back', () => {
      expect(describeApiError(new HttpErrorResponse({ status: 0, error: new ProgressEvent('error') })))
        .toBe('The server could not be reached.');
    });
  });
});

describe('listRoute', () => {
  it('reads a service whose GetAll takes its own request from /GetAll, and every other from /all', () => {
    expect(['OpportunityProducts', 'Quotes', 'QuoteLineItems', 'Orders', 'OpportunityContactRoles'].map(listRoute))
      .toEqual(['GetAll', 'GetAll', 'GetAll', 'GetAll', 'GetAll']);
    expect(['Contacts', 'Products', 'PricebookEntries', 'Cases', 'Labels'].map(listRoute)).toEqual(['all', 'all', 'all', 'all', 'all']);
  });
});
