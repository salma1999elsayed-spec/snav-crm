import { of } from 'rxjs';
import { ImportResult, ImportRowMatch } from '../shared/data-import-wizard/import-schema';
import { LeadsService } from './leads.service';

describe('LeadsService import', () => {
  let api: { page: jasmine.Spy; create: jasmine.Spy; update: jasmine.Spy };
  let service: LeadsService;

  const existing = [
    { id: 'lead-1', firstName: 'Mary', lastName: 'Buyer', email: 'mary@veynor.example', phone: '+966 50 123 4567' },
  ];
  const rows = [
    { firstName: 'Mary', lastName: 'Buyer', company: 'Veynor', email: 'MARY@veynor.example', __row: 2 },
    { firstName: 'Dana', lastName: 'Lee', company: 'Veynor Three', phone: '050 123 4567', __row: 3 },
    { firstName: 'Omar', lastName: 'Saleh', company: 'Veynor Two', email: 'omar@veynor2.example', __row: 4 },
  ];

  beforeEach(() => {
    api = {
      page: jasmine.createSpy('page').and.returnValue(of({ items: existing, pageInfo: { totalItems: 1 } })),
      create: jasmine.createSpy('create').and.returnValue(of({ data: { id: 'new-lead' } })),
      update: jasmine.createSpy('update').and.returnValue(of({ data: {} })),
    };
    // getLeadSourcesLookup() bypasses CrmApiClient.lookupAll() (it needs the full rows, code included,
    // not { id, text }) and POSTs LeadSources/v1/all on the BFF, unwrapping { items: [...] }.
    const http = { post: jasmine.createSpy('post').and.returnValue(of({ items: [] })) };
    service = new LeadsService(api as any, {} as any, {} as any, {} as any, http as any);
  });

  it('matches existing leads by Email, then by Phone', () => {
    let matches: ImportRowMatch[] = [];
    service.matchLeads(rows).subscribe(m => matches = m);

    expect(matches).toEqual([
      { existingId: 'lead-1', matchedOn: 'Email' },
      { existingId: 'lead-1', matchedOn: 'Phone' },
      { existingId: null },
    ]);
  });

  it('Add new records: skips the rows that match an existing lead and adds the rest', () => {
    let result!: ImportResult;
    service.importLeads(rows, 'add').subscribe(r => result = r);

    expect(api.create).toHaveBeenCalledOnceWith('Leads', jasmine.objectContaining({ lastName: 'Saleh', email: 'omar@veynor2.example' }));
    expect(api.update).not.toHaveBeenCalled();
    expect(result).toEqual(jasmine.objectContaining({ imported: 1, updated: 0, skipped: 2, failed: 0 }));
    // A row is named "Company (First Last)" in the notes, so two people with the same name at
    // different companies can be told apart. This expectation still read the name on its own,
    // from before that prefix was added, and had been failing ever since.
    expect(result.notes).toContain('Veynor (Mary Buyer): skipped, it matches an existing lead by Email.');
  });

  it('Add new and update existing records: updates the matching lead and adds the new one', () => {
    let result!: ImportResult;
    service.importLeads([rows[0], rows[2]], 'upsert').subscribe(r => result = r);

    expect(api.update).toHaveBeenCalledOnceWith('Leads', 'lead-1', jasmine.objectContaining({ email: 'MARY@veynor.example' }));
    expect(api.create).toHaveBeenCalledTimes(1);
    expect(result).toEqual(jasmine.objectContaining({ imported: 1, updated: 1, skipped: 0 }));
  });

  it('Update existing records: skips a row with no matching lead', () => {
    let result!: ImportResult;
    service.importLeads([rows[2]], 'update').subscribe(r => result = r);

    expect(api.create).not.toHaveBeenCalled();
    expect(result).toEqual(jasmine.objectContaining({ imported: 0, updated: 0, skipped: 1 }));
  });

  it('commits with the matches the wizard showed rather than looking again', () => {
    service.importLeads([rows[2]], 'update', [{ existingId: 'lead-9', matchedOn: 'Email' }]).subscribe();

    expect(api.page).not.toHaveBeenCalled();
    expect(api.update).toHaveBeenCalledOnceWith('Leads', 'lead-9', jasmine.any(Object));
  });
});
