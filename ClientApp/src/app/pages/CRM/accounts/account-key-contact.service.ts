import { Injectable } from '@angular/core';
import { Observable } from 'rxjs';
import { map, switchMap } from 'rxjs/operators';
import { AccountsService } from './accounts.service';
import { GUID_PATTERN } from '../crm-payload.util';

/**
 * An account's key (primary) contact, set from the account page or from the contact's own page.
 * It is Account.PrimaryContactId on the server (Create/UpdateAccountRequest and AccountResponse
 * carry it): read from the account, and saved on it. Nothing of it is kept on the device.
 */
@Injectable({ providedIn: 'root' })
export class AccountKeyContactService {
  constructor(private accounts: AccountsService) { }

  /** The account's key contact as the server holds it, or null. A failed read reaches the caller. */
  keyContactOf(accountId: string): Observable<string | null> {
    return this.accounts.getById(accountId).pipe(
      map(dto => {
        const server = (dto as any)?.primaryContactId;
        return typeof server === 'string' && GUID_PATTERN.test(server) ? server : null;
      }),
    );
  }

  /**
   * Makes `contactId` the account's key contact, or clears it (null), on the server, and answers with
   * the key contact the server holds afterwards, read back from it. The server keeps a stored key
   * contact when an update names none (UpdateAccountRequest: "" keeps it), so a clear can come back
   * with the old one; the caller shows what the server answered (KEY_CONTACT_NOT_CLEARED).
   */
  set(accountId: string, contactId: string | null): Observable<string | null> {
    return this.accounts.edit(accountId, { primaryContactId: contactId || '' } as any).pipe(
      switchMap(() => this.keyContactOf(accountId)),
    );
  }
}

/** Why the account read back has another key contact than the one just saved. */
export const KEY_CONTACT_NOT_TAKEN = 'The server did not keep this contact as the key contact; the account shows the one it holds.';

/** Why a cleared key contact came back: the server cannot clear one yet. */
export const KEY_CONTACT_NOT_CLEARED =
  'The server kept the key contact: it cannot clear an account\'s key contact yet, only replace it with another contact.';
