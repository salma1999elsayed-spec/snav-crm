import { of, throwError } from 'rxjs';
import { commitImportRows, importNumber, importOutcome, matchImportRows, matchPhone, resolveLookupId } from './crm-import.util';
import { ImportAction, ImportResult, ImportRowMatch } from './import-schema';

const LEAD_RULES = [
  { label: 'Email', row: (r: any) => r.email, record: (d: any) => d.email },
  { label: 'Phone', row: (r: any) => r.phone, record: (d: any) => d.phone, normalize: matchPhone },
];

const existingLeads = [
  { id: 'lead-1', email: 'Mary@Veynor.example', phone: '+966 50 123 4567' },
  { id: 'lead-2', email: 'omar@veynor.example', phone: '0507654321' },
  { id: 'lead-3', email: 'shared@veynor.example', phone: '' },
  { id: 'lead-4', email: 'shared@veynor.example', phone: '' },
];

describe('a number column', () => {
  it('reads what spreadsheets export: separators, currency signs and percentages', () => {
    expect(importNumber('1,200.50')).toBe(1200.5);
    expect(importNumber('$4.50')).toBe(4.5);
    expect(importNumber('35%')).toBe(35);
    expect(importNumber(' 0 ')).toBe(0);
    expect(importNumber(7)).toBe(7);
  });

  it('is nothing when blank or not a number, so it is left out', () => {
    ['', '   ', null, undefined, 'n/a'].forEach(value => expect(importNumber(value)).toBeUndefined());
  });
});

describe('import matching', () => {
  it('matches by email ignoring case and spaces, then by phone digits, and leaves the rest new', () => {
    expect(matchImportRows([
      { email: ' mary@veynor.EXAMPLE ' },
      { email: 'someone@new.example', phone: '050-765-4321' },
      { email: 'another@new.example', phone: '0500000000' },
    ], existingLeads, LEAD_RULES)).toEqual([
      { existingId: 'lead-1', matchedOn: 'Email' },
      { existingId: 'lead-2', matchedOn: 'Phone' },
      { existingId: null },
    ]);
  });

  it('reads a local and an international form of a phone number as the same number', () => {
    expect(matchPhone('+966 50 123 4567')).toBe(matchPhone('050 123 4567'));
    expect(matchPhone('12345')).toBe('');
  });

  it('does not guess between several records that share the matched value', () => {
    expect(matchImportRows([{ email: 'shared@veynor.example' }], existingLeads, LEAD_RULES))
      .toEqual([{ existingId: null, matchedOn: 'Email', ambiguous: 2 }]);
  });

  it('marks a row that repeats an earlier row of the same file', () => {
    const matches = matchImportRows([{ email: 'a@x.example' }, { email: 'b@x.example' }, { email: 'A@X.example' }], existingLeads, LEAD_RULES);
    expect(matches[2]).toEqual({ existingId: null, matchedOn: 'Email', duplicateOf: 0 });
  });

  it('resolves a lookup by its label or by its id', () => {
    const accounts = [{ label: 'Veynor', value: '7c9e6679-7425-40de-944b-e07fc1f90ae7' }];
    expect(resolveLookupId(accounts, 'veynor ')).toBe('7c9e6679-7425-40de-944b-e07fc1f90ae7');
    expect(resolveLookupId(accounts, '7C9E6679-7425-40DE-944B-E07FC1F90AE7')).toBe('7c9e6679-7425-40de-944b-e07fc1f90ae7');
    expect(resolveLookupId(accounts, 'Other')).toBeUndefined();
  });
});

describe('import actions', () => {
  const matched: ImportRowMatch = { existingId: 'lead-1', matchedOn: 'Email' };
  const fresh: ImportRowMatch = { existingId: null };

  it('decides what each action does with a matched and a new row', () => {
    expect([importOutcome(matched, 'add'), importOutcome(fresh, 'add')]).toEqual(['skip', 'add']);
    expect([importOutcome(matched, 'update'), importOutcome(fresh, 'update')]).toEqual(['update', 'skip']);
    expect([importOutcome(matched, 'upsert'), importOutcome(fresh, 'upsert')]).toEqual(['update', 'add']);
    expect(importOutcome({ existingId: null, matchedOn: 'Email', duplicateOf: 0 }, 'upsert')).toBe('skip');
    expect(importOutcome({ existingId: null, matchedOn: 'Email', ambiguous: 2 }, 'upsert')).toBe('skip');
  });

  function run(action: ImportAction, add = jasmine.createSpy('add').and.returnValue(of({}))) {
    const edit = jasmine.createSpy('edit').and.returnValue(of({}));
    let result!: ImportResult;
    commitImportRows({
      rows: [{ email: 'mary@veynor.example', __row: 2 }, { email: 'new@x.example', __row: 3 }, { email: 'MARY@veynor.example', __row: 4 }],
      action,
      matches: [matched, fresh, { existingId: null, matchedOn: 'Email', duplicateOf: 0 }],
      singular: 'lead',
      toDto: (r: any) => ({ email: r.email }),
      add,
      edit,
      describe: (r: any) => `Row ${r.__row}`,
    }).subscribe(r => result = r);
    return { result, add, edit };
  }

  it('Add new records: adds the new row and skips the match and the repeat, saying why', () => {
    const { result, add, edit } = run('add');
    expect(add).toHaveBeenCalledOnceWith({ email: 'new@x.example' });
    expect(edit).not.toHaveBeenCalled();
    expect(result).toEqual(jasmine.objectContaining({ imported: 1, updated: 0, skipped: 2, failed: 0 }));
    expect(result.notes).toEqual(jasmine.arrayContaining([
      'Row 2: skipped, it matches an existing lead by Email.',
      'Row 4: skipped, it has the same Email as row 2 of the file.',
    ]));
  });

  it('Update existing records: updates the match and skips the new row', () => {
    const { result, add, edit } = run('update');
    expect(edit).toHaveBeenCalledOnceWith('lead-1', { email: 'mary@veynor.example' });
    expect(add).not.toHaveBeenCalled();
    expect(result).toEqual(jasmine.objectContaining({ imported: 0, updated: 1, skipped: 2 }));
    expect(result.notes).toContain('Row 3: skipped, no existing lead matches it.');
  });

  it('Add new and update existing records: does both', () => {
    const { result, add, edit } = run('upsert');
    expect(edit).toHaveBeenCalledOnceWith('lead-1', jasmine.any(Object));
    expect(add).toHaveBeenCalledOnceWith({ email: 'new@x.example' });
    expect(result).toEqual(jasmine.objectContaining({ imported: 1, updated: 1, skipped: 1, failed: 0 }));
  });

  it('counts a row the server rejects as failed and carries on', () => {
    const add = jasmine.createSpy('add').and.returnValue(throwError(() => ({ error: { errors: { email: ['Email is taken.'] } } })));
    const { result } = run('upsert', add);
    expect(result).toEqual(jasmine.objectContaining({ imported: 0, updated: 1, failed: 1 }));
    expect(result.errors).toEqual(['Row 3: email: Email is taken.']);
  });
});
