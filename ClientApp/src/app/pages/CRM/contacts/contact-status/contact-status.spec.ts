import { HttpErrorResponse } from '@angular/common/http';
import { MessageService } from 'primeng/api';
import { of, throwError } from 'rxjs';

import { contactStatusFields, contactStatusOf, contactStatusReasons, matchesStatusFilter } from './contact-status';
import { ContactStatusDialogComponent } from './contact-status-dialog.component';
import { ContactStatusService, STATUS_ROUTE_MISSING } from './contact-status.service';

const ID = 'c1c1c1c1-c1c1-41c1-81c1-c1c1c1c1c1c1';

function settle<T>(source: any): { value?: T; error?: any } {
  const out: { value?: T; error?: any } = {};
  source.subscribe({ next: (v: T) => out.value = v, error: (e: any) => out.error = e }).unsubscribe();
  return out;
}

describe('contact status', () => {
  it('reads the status the server stores, and anything else as Active', () => {
    expect(contactStatusOf('Left Company')).toBe('Left Company');
    expect(contactStatusOf('leftcompany')).toBe('Left Company');
    expect(contactStatusOf('inactive')).toBe('Inactive');
    expect(contactStatusOf('')).toBe('Active');
    expect(contactStatusOf(null)).toBe('Active');
  });

  it('asks a reason for Inactive and Left Company only', () => {
    expect(contactStatusReasons('Active')).toEqual([]);
    expect(contactStatusReasons('Left Company')).toContain('Left the company');
    expect(contactStatusReasons('Inactive')).toEqual(['Wrong or outdated details', 'Duplicate', 'Asked not to be contacted', 'Other']);
  });

  it('filters by status, or not at all', () => {
    expect(matchesStatusFilter(undefined, 'Active')).toBeTrue();
    expect(matchesStatusFilter('Inactive', 'Active')).toBeFalse();
    expect(matchesStatusFilter('Left Company', 'Left Company')).toBeTrue();
    expect(matchesStatusFilter('Inactive', 'All')).toBeTrue();
  });

  it('shows the status the server holds, with why, since when and the last change', () => {
    expect(contactStatusFields({ id: ID, status: 'Active', lastModifiedAt: '2026-10-01T10:00:00.000Z' }))
      .toEqual({ status: 'Active', deactivation: null, lastModified: '2026-10-01T10:00:00.000Z' });
    expect(contactStatusFields({
      id: ID, status: 'Left Company', deactivationReason: 'Changed role', statusDetails: 'Moved to Dubai',
      deactivatedAt: '2026-10-14T09:00:00.000Z', lastModifiedAt: '2026-10-14T09:00:00.000Z',
    })).toEqual({
      status: 'Left Company',
      deactivation: jasmine.objectContaining({ reason: 'Changed role', at: '2026-10-14T09:00:00.000Z', details: 'Moved to Dubai' }) as any,
      lastModified: '2026-10-14T09:00:00.000Z',
    });
    expect(contactStatusFields({ id: ID }).lastModified).toBeNull();
  });
});

describe('ContactStatusService', () => {
  let activation: { setContactActive: jasmine.Spy };
  let api: { update: jasmine.Spy };
  let service: ContactStatusService;

  beforeEach(() => {
    activation = { setContactActive: jasmine.createSpy('setContactActive') };
    api = { update: jasmine.createSpy('update') };
    // The contract declares status, statusReason and statusDetails on PUT Contacts: the update is the way in.
    service = new ContactStatusService(api as any, activation as any);
  });

  it('saves on the server with the reason and details', () => {
    api.update.and.returnValue(of({ data: { id: ID, status: 'Left Company', statusReason: 'Changed Role', lastModifiedAt: '2026-10-14T09:00:00Z' } }));

    const { value } = settle<any>(service.change(ID, 'Left Company', 'Changed Role', ' Moved to Dubai '));

    expect(api.update).toHaveBeenCalledOnceWith('Contacts', ID, { status: 'Left Company', statusReason: 'Changed Role', statusDetails: 'Moved to Dubai' });
    expect(activation.setContactActive).not.toHaveBeenCalled();
    expect(value.savedOn).toBe('server');
    expect(value.status).toBe('Left Company');
    expect(value.deactivation.reason).toBe('Changed Role');
    expect(value.deactivation.details).toBe('Moved to Dubai');
  });

  it('reactivates without a reason', () => {
    api.update.and.returnValue(of({ data: { id: ID, status: 'Active' } }));
    const { value } = settle<any>(service.change(ID, 'Active', 'ignored', 'ignored too'));
    expect(api.update).toHaveBeenCalledOnceWith('Contacts', ID, { status: 'Active', statusReason: '', statusDetails: '' });
    expect(value.deactivation).toBeNull();
  });

  it('goes through SetActive when the update answers with the old status', () => {
    api.update.and.returnValue(of({ data: { id: ID, status: 'Active' } }));
    activation.setContactActive.and.returnValue(of({ id: ID, status: 'Inactive', deactivationReason: 'Duplicate' }));
    const { value } = settle<any>(service.change(ID, 'Inactive', 'Duplicate'));
    expect(activation.setContactActive).toHaveBeenCalledOnceWith(ID, false, 'Duplicate', false, null);
    expect(value.savedOn).toBe('server');
  });

  it('fails, keeping nothing on this device, when neither way reaches the server (405)', () => {
    api.update.and.returnValue(of({ data: { id: ID, status: 'Active' } }));
    activation.setContactActive.and.returnValue(throwError(() => new HttpErrorResponse({ status: 405, statusText: 'Method Not Allowed' })));

    const { value, error } = settle<any>(service.change(ID, 'Inactive', 'Duplicate', 'Same as Sara A.'));

    expect(value).toBeUndefined();
    expect(error.error.title).toBe(STATUS_ROUTE_MISSING);
  });

  it('fails, saving nothing, while the server cannot be reached', () => {
    api.update.and.returnValue(throwError(() => new HttpErrorResponse({ status: 0, error: new ProgressEvent('error') })));
    const { value, error } = settle<any>(service.change(ID, 'Inactive', 'Duplicate'));
    expect(value).toBeUndefined();
    expect(error.status).toBe(0);
    expect(activation.setContactActive).not.toHaveBeenCalled();
  });

  it('passes on the server refusing the change, with its message', () => {
    api.update.and.returnValue(throwError(() => ({ status: 400, error: { title: 'Say why the contact is Inactive.' } })));
    expect(settle(service.change(ID, 'Inactive', 'x')).error.error.title).toBe('Say why the contact is Inactive.');
  });

  it('refuses Inactive or Left Company without a reason before asking the server', () => {
    expect(settle(service.change(ID, 'Left Company', ' ')).error.error.title).toBe('Say why the contact is Left Company.');
    expect(api.update).not.toHaveBeenCalled();
    expect(activation.setContactActive).not.toHaveBeenCalled();
  });

  it('refuses a contact the server does not hold, keeping nothing', () => {
    const { value, error } = settle<any>(service.change('local-contact-1', 'Inactive', 'Other: moved'));
    expect(value).toBeUndefined();
    expect(error.error.title).toContain('not on the server');
    expect(api.update).not.toHaveBeenCalled();
  });
});

describe('ContactStatusDialogComponent', () => {
  let statuses: { change: jasmine.Spy };
  let messages: { add: jasmine.Spy };
  let dialog: ContactStatusDialogComponent;

  beforeEach(() => {
    statuses = { change: jasmine.createSpy('change') };
    messages = { add: jasmine.createSpy('add') };
    dialog = new ContactStatusDialogComponent(statuses as any, messages as unknown as MessageService);
    dialog.contact = { id: ID, name: 'Sara Adel', account: 'Acme', status: 'Active' };
    dialog.reset();
  });

  it('describes Active, and asks no reason for it', () => {
    expect(dialog.description).toBe('Currently available as an active contact');
    expect(dialog.reasons).toEqual([]);
    expect(dialog.canSave).toBeFalse();
  });

  it('needs a reason for Left Company or Inactive; the details are optional, up to 500 characters', () => {
    dialog.status = 'Left Company';
    expect(dialog.canSave).toBeFalse();
    dialog.reason = 'Left the company';
    expect(dialog.canSave).toBeTrue();
    dialog.details = 'x'.repeat(501);
    expect(dialog.canSave).toBeFalse();
    dialog.details = 'x'.repeat(500);
    expect(dialog.canSave).toBeTrue();
  });

  it('offers each status its own reasons, and drops one the new status does not have', () => {
    dialog.status = 'Inactive';
    dialog.reason = 'Duplicate';
    dialog.status = 'Left Company';
    dialog.onStatusChange();
    expect(dialog.reason).toBe('');
  });

  it('reactivates an inactive contact without a reason', () => {
    dialog.contact = { id: ID, name: 'Sara Adel', status: 'Inactive' };
    dialog.reset();
    dialog.status = 'Active';
    expect(dialog.canSave).toBeTrue();
  });

  it('sends the status, reason and details, hands the page the result, closes, and says so', () => {
    const result = { status: 'Inactive', deactivation: null, lastModified: '2026-10-14T09:00:00Z', savedOn: 'server' };
    statuses.change.and.returnValue(of(result));
    const changed = jasmine.createSpy('changed');
    const visible = jasmine.createSpy('visible');
    dialog.changed.subscribe(changed);
    dialog.visibleChange.subscribe(visible);
    dialog.status = 'Inactive';
    dialog.reason = 'Wrong or outdated details';
    dialog.details = 'Bounced twice';

    dialog.save();

    expect(statuses.change).toHaveBeenCalledOnceWith(ID, 'Inactive', 'Wrong or outdated details', 'Bounced twice');
    expect(changed).toHaveBeenCalledOnceWith(result);
    expect(visible).toHaveBeenCalledWith(false);
    expect(messages.add.calls.mostRecent().args[0]).toEqual(jasmine.objectContaining({ severity: 'success', detail: 'Sara Adel is now Inactive.' }));
  });

  it('shows the server message itself, not [object Object]', () => {
    statuses.change.and.returnValue(throwError(() => ({ status: 409, error: { title: 'The contact was changed by someone else.' } })));
    dialog.status = 'Inactive';
    dialog.reason = 'Duplicate';

    dialog.save();

    expect(dialog.error).toBe('The contact was changed by someone else.');
    expect(messages.add.calls.mostRecent().args[0].detail).toBe('The contact was changed by someone else.');
    expect(dialog.saving).toBeFalse();
  });
});
