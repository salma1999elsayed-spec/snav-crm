import { Injectable } from '@angular/core';
import { LazyLoadEvent } from 'primeng/api';
import { map, Observable } from 'rxjs';
import { ICustomGridService, DataResult } from '../../../shared/custom-grid/ICustom-grid-service';
import { ContactDto, CrmApiResponse } from '../crm-api.models';
import { ImportResult, ImportAction, ImportRowMatch } from '../shared/data-import-wizard/import-schema';
import { commitImportRows, resolveLookupId, matchImportRows } from '../shared/data-import-wizard/crm-import.util';
import { forkJoin, of } from 'rxjs';
import { catchError, switchMap } from 'rxjs/operators';
import { AccountsService } from '../accounts/accounts.service';
import { CrmApiClient } from '../api/crm-api-client.service';
import { LIST_FETCH_SIZE } from '../api/crm-api.contract';
import { GUID_PATTERN } from '../crm-payload.util';

/** A contact to create under an account. */
export interface NewAccountContact {
  accountId: string;
  salutation?: string;
  firstName?: string;
  lastName: string;
  email?: string;
  phone?: string;
  title?: string;
  /** The owner's user id; the server makes the signed-in user the owner when there is none. */
  owner?: string;
  /** The mailing address; a converted lead's address. */
  mailingStreet?: string;
  mailingCity?: string;
  mailingState?: string;
  mailingZip?: string;
  mailingCountry?: string;
}

@Injectable({
  providedIn: 'root'
})
export class ContactService implements ICustomGridService {
  data: any[] = [];
  dataId: any;

  constructor(
    private api: CrmApiClient,
    private accountsService: AccountsService,
  ) { }

  LoadDate(event: LazyLoadEvent): Observable<DataResult<ContactDto>> {
    return this.api.page<ContactDto>('Contacts', event).pipe(
      map(page => ({ Data: page.items, TotalCount: page.pageInfo.totalItems })),
    );
  }

  /**
   * Builds the create/update request from a contact form's values.
   *
   * Exactly the fields of CreateContactRequest/UpdateContactRequest, the mailing address and mobile
   * among them, and the BFF rejects undeclared keys. Salutation, description and email opt-out are in neither
   * request, so the forms do not ask for them. Blanks are kept on
   * purpose: an edit merges into the server's record, and a blank is how a cleared field reaches
   * it. The name goes over the wire as fullName on both the create and the edit — neither request
   * declares firstName/lastName, so the contract drops those two and the server splits fullName
   * into the names its validator checks.
   *
   * The account is the id the form picked (`accountId`). `accounts` is the id/name lookup the
   * caller already holds, for a form that still collects the account by name (the CRM home page).
   * It lives here rather than in a page so the Contacts list and the CRM home page build the same
   * request; the two used to be separate and could drift apart silently.
   */
  toContactDto(c: any, accounts: { id: string; name: string }[]): ContactDto {
    const account = accounts.find(a => a.name.toLowerCase().trim() === (c.accountName || '').toLowerCase().trim());
    const pickedId = typeof c.accountId === 'string' && GUID_PATTERN.test(c.accountId) ? c.accountId : undefined;
    return {
      id: c.id,
      code: c.code,
      // The picked account; else the one named. A name that matches no account leaves the link alone.
      accountId: pickedId ?? account?.id ?? ((c.accountName || '').trim() ? undefined : ''),
      title: c.title,
      firstName: c.firstName,
      lastName: c.lastName,
      fullName: `${c.firstName || ''} ${c.lastName || ''}`.trim(),
      email: c.email,
      phone: c.phone,
      phoneExtension: c.phoneExtension,
      fax: c.fax,
      mobile: c.mobile,
      position: c.position || c.title,
      department: (c.department || '').trim() || undefined,
      mailingStreet: c.mailingStreet,
      mailingCity: c.mailingCity,
      mailingState: c.mailingState,
      mailingZip: c.mailingZip,
      mailingCountry: c.mailingCountry,
    };
  }

  add(item: ContactDto): Observable<CrmApiResponse<ContactDto>> {
    return this.api.create<ContactDto>('Contacts', item);
  }

  createForAccount(contact: NewAccountContact): Observable<CrmApiResponse<ContactDto>> {
    const firstName = (contact.firstName || '').trim();
    const lastName = (contact.lastName || '').trim();
    return this.api.create<ContactDto>('Contacts', {
      accountId: contact.accountId,
      firstName,
      lastName,
      // CreateContactRequest declares FullName, not FirstName/LastName, so those two are dropped
      // in transit and the server's validator then rejects the create as "'First Name' must not be
      // empty" — with the name plainly in the payload. That is what stopped every lead conversion
      // after the Account. The backend splits FullName back into the two names it validates, so
      // sending it is what actually carries the name across. The other contact forms send it too.
      fullName: `${firstName} ${lastName}`.trim(),
      ...(contact.salutation?.trim() ? { salutation: contact.salutation.trim() } : {}),
      email: contact.email,
      phone: contact.phone,
      title: contact.title,
      position: contact.title,
      ...(contact.owner ? { owner: contact.owner } : {}),
      // Only the parts of the address there are.
      ...Object.fromEntries(Object.entries({
        mailingStreet: contact.mailingStreet, mailingCity: contact.mailingCity, mailingState: contact.mailingState,
        mailingZip: contact.mailingZip, mailingCountry: contact.mailingCountry,
      }).filter(([, v]) => !!v)),
    });
  }

  /**
   * A contact as the pages read it, from the server's ContactResponse alone. The server keeps one
   * name, FullName: it is split for display as the server splits it — the last word is the last
   * name, the rest the first name; one word is a last name alone (only the last name is required).
   * A name entered as "Mary Ann" + "Smith" therefore reads back as "Mary Ann Smith" split there.
   */
  toView(dto: ContactDto & Record<string, any>): ContactDto & { firstName: string; lastName: string; owner: string } {
    const { first, last } = splitFullName(dto.fullName);
    const account = dto.accountId as unknown;
    return {
      ...dto,
      accountId: account && typeof account === 'object' ? (account as { id?: string }).id ?? null : dto.accountId,
      firstName: first,
      lastName: last,
      // The owner's user id, as the server holds it (ContactResponse.Owner).
      owner: dto['owner'] || '',
    };
  }

  deleteDataContact(id: string): Observable<CrmApiResponse<ContactDto>> {
    return this.api.remove<ContactDto>('Contacts', id);
  }

  getContactById(id: string): Observable<ContactDto> {
    return this.api.getById<ContactDto>('Contacts', id);
  }

  edit(id: string, contact: ContactDto): Observable<CrmApiResponse<ContactDto>> {
    return this.api.update<ContactDto>('Contacts', id, contact);
  }

  importContacts(rows: any[], action: ImportAction, matches?: ImportRowMatch[]): Observable<ImportResult> {
    return forkJoin({
      accounts: this.accountsService.getLookup().pipe(
        map(list => list.map(a => ({ label: a.description || a.code || '', value: a.id! }))),
        catchError(() => of([] as { label: string; value: string }[])),
      ),
      matches: matches ? of(matches) : this.matchContacts(rows).pipe(catchError(() => of(rows.map((): ImportRowMatch => ({ existingId: null }))))),
    }).pipe(
      switchMap(({ accounts, matches }) => commitImportRows<ContactDto>({
        rows,
        action,
        matches,
        singular: 'contact',
        toDto: (r) => {
          const accountId = resolveLookupId(accounts, r.accountName);
          if (r.accountName && !accountId) {
            throw new Error(`no account named "${r.accountName}" exists.`);
          }
          return {
            accountId,
            firstName: r.firstName,
            lastName: r.lastName,
            fullName: `${r.firstName || ''} ${r.lastName || ''}`.trim(),
            title: r.title,
            position: r.title,
            email: r.email,
            phone: r.phone,
            reportsTo: r.reportsTo,
            mailingStreet: r.mailingStreet,
            mailingCity: r.mailingCity,
            mailingCountry: r.mailingCountry,
          };
        },
        add: (dto) => this.add(dto),
        edit: (id, dto) => this.edit(id, dto),
        describe: (r, i) => `${r.firstName || ''} ${r.lastName || ''}`.trim() || `Row ${r.__row ?? i + 2}`,
      })),
    );
  }

  matchContacts(rows: any[]): Observable<ImportRowMatch[]> {
    return this.LoadDate({ first: 0, rows: LIST_FETCH_SIZE } as any).pipe(
      map(res => matchImportRows(rows, (res.Data || []) as any[], [
        { label: 'Contact ID', row: r => r.recordId, record: d => d.id },
        { label: 'Email', row: r => r.email, record: d => d.email },
        { label: 'Name', row: r => `${r.firstName || ''} ${r.lastName || ''}`, record: d => d.fullName },
      ])),
    );
  }
}
/**
 * A contact's FullName split as the server splits it: the last word is the last name, the rest the
 * first name; one word is a last name alone. For display and for the edit form's two fields only:
 * the server keeps the one name.
 */
export function splitFullName(fullName: string | null | undefined): { first: string; last: string } {
  const words = (fullName || '').trim().split(/\s+/).filter(Boolean);
  return { first: words.slice(0, -1).join(' '), last: words.length ? words[words.length - 1] : '' };
}
