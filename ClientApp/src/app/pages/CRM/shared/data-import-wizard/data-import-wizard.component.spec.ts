import { TestBed } from '@angular/core/testing';
import { NoopAnimationsModule } from '@angular/platform-browser/animations';
import { of, throwError } from 'rxjs';
import { DataImportWizardComponent } from './data-import-wizard.component';
import { DataImportWizardModule } from './data-import-wizard.module';
import { ACCOUNT_IMPORT_SCHEMA, ImportRowMatch, ImportSchema, LEAD_IMPORT_SCHEMA } from './import-schema';

describe('DataImportWizardComponent', () => {
  let wizard: DataImportWizardComponent;

  beforeEach(() => {
    TestBed.configureTestingModule({ imports: [DataImportWizardModule, NoopAnimationsModule] });
    wizard = TestBed.createComponent(DataImportWizardComponent).componentInstance;
  });

  /** Loads a file as the upload step would, then auto-maps it. */
  function load(schema: ImportSchema, headers: string[], rows: string[][]): void {
    wizard.schema = schema;
    wizard.headers = headers;
    wizard.rawRows = rows.map(values => {
      const row: Record<string, string> = {};
      headers.forEach((h, i) => row[h] = values[i] ?? '');
      return row;
    });
    (wizard as any).autoMatch();
  }

  const mappedTo = (header: string) => wizard.mappings.find(m => m.csvColumn === header)?.targetKey;

  describe('auto-mapping', () => {
    it('does not map a column of amounts to Email, even when its header says Email', () => {
      load(LEAD_IMPORT_SCHEMA, ['Last Name', 'Company', 'Email', 'Annual Revenue'], [
        ['Buyer', 'Veynor', '1,200,000', '1,200,000'],
        ['Saleh', 'Veynor Two', '950,000', '950,000'],
      ]);

      expect(mappedTo('Email')).toBe('');
      expect(wizard.mappings.find(m => m.csvColumn === 'Email')?.note).toContain('Not mapped to Email');
      expect(mappedTo('Last Name')).toBe('lastName');
      expect(mappedTo('Company')).toBe('company');
    });

    it('maps headers that contain a field name when the values fit, preferring a typed field', () => {
      load(LEAD_IMPORT_SCHEMA, ['Surname', 'Organization', 'Primary Email Address', 'Company Phone', 'Deal Value'], [
        ['Buyer', 'Veynor', 'mary@veynor.example', '+966 50 123 4567', '1,200,000'],
      ]);

      expect(mappedTo('Surname')).toBe('lastName');
      expect(mappedTo('Organization')).toBe('company');
      expect(mappedTo('Primary Email Address')).toBe('email');
      expect(mappedTo('Company Phone')).toBe('phone');
      expect(mappedTo('Deal Value')).toBe('');
    });

    it('maps Account ID, Email and a formatted Annual Revenue for accounts', () => {
      load(ACCOUNT_IMPORT_SCHEMA, ['Account ID', 'Account Name', 'Email Address', 'Annual Revenue'], [
        ['7c9e6679-7425-40de-944b-e07fc1f90ae7', 'Veynor', 'info@veynor.example', '$1,200,000'],
      ]);

      expect(mappedTo('Account ID')).toBe('recordId');
      expect(mappedTo('Account Name')).toBe('accountName');
      expect(mappedTo('Email Address')).toBe('email');
      expect(mappedTo('Annual Revenue')).toBe('annualRevenue');
    });

    it('warns about a column mapped by hand to a field its values do not fit', () => {
      load(LEAD_IMPORT_SCHEMA, ['Revenue'], [['1,200,000']]);
      const column = wizard.mappings[0];
      column.targetKey = 'email';
      expect(wizard.mappingWarning(column)).toBe('Most values in this column are not email addresses.');
    });
  });

  describe('steps', () => {
    const leadFile = () => load(LEAD_IMPORT_SCHEMA, ['Last Name', 'Company', 'Lead Status', 'Email'], [
      ['Buyer', 'Veynor', 'New', 'mary@veynor.example'],
      ['Saleh', 'Veynor Two', 'New', 'omar@new.example'],
    ]);
    const matches: ImportRowMatch[] = [{ existingId: 'lead-1', matchedOn: 'Email' }, { existingId: null }];

    it('goes Upload, Map Fields, Validate & Match, Done, importing with the chosen action and the matches shown', () => {
      leadFile();
      const match = jasmine.createSpy('match').and.returnValue(of(matches));
      const commit = jasmine.createSpy('commit').and.returnValue(of({ imported: 1, updated: 1, skipped: 0, failed: 0, errors: [] }));
      wizard.match = match;
      wizard.commit = commit;

      expect(wizard.stepLabels).toEqual(['Upload', 'Map Fields', 'Validate & Match', 'Done']);
      wizard.next();
      expect(wizard.step).toBe(2);
      wizard.next();
      expect(wizard.step).toBe(3);
      expect(match).toHaveBeenCalledOnceWith([
        jasmine.objectContaining({ lastName: 'Buyer', email: 'mary@veynor.example', __row: 2 }),
        jasmine.objectContaining({ lastName: 'Saleh', email: 'omar@new.example', __row: 3 }),
      ]);

      expect(wizard.action).toBe('add');
      expect(wizard.matchedCount).toBe(1);
      expect(wizard.newCount).toBe(1);
      expect(wizard.plan).toEqual({ add: 1, update: 0, skip: 1 });

      wizard.action = 'upsert';
      expect(wizard.plan).toEqual({ add: 1, update: 1, skip: 0 });

      wizard.next();
      expect(commit).toHaveBeenCalledOnceWith(jasmine.any(Array), 'upsert', matches);
      expect(wizard.step).toBe(4);
      expect(wizard.result).toEqual(jasmine.objectContaining({ imported: 1, updated: 1 }));
    });

    it('counts every row as new and says so when existing records cannot be checked', () => {
      leadFile();
      wizard.match = () => throwError(() => new Error('offline'));
      wizard.next();
      wizard.next();

      expect(wizard.matchError).toContain('could not be checked');
      expect(wizard.matching).toBeFalse();
      expect(wizard.plan).toEqual({ add: 2, update: 0, skip: 0 });
    });

    it('does not import when the chosen action would skip every row', () => {
      leadFile();
      const commit = jasmine.createSpy('commit');
      wizard.match = () => of([{ existingId: null }, { existingId: null }]);
      wizard.commit = commit;
      wizard.next();
      wizard.next();
      wizard.action = 'update';

      expect(wizard.importCount).toBe(0);
      wizard.next();
      expect(commit).not.toHaveBeenCalled();
      expect(wizard.step).toBe(3);
    });

    it('goes back from Validate & Match to Map Fields', () => {
      leadFile();
      wizard.next();
      wizard.next();
      wizard.back();
      expect(wizard.step).toBe(2);
    });

    it('auto-maps customer files like All Customers.xlsx without blocking on Lead Status', () => {
      load(LEAD_IMPORT_SCHEMA, [
        'Customer Code', 'Customer Name', 'VAT / Tax ID', 'Company', 'Phone', 'Email',
        'Job Title', 'Address Line 1', 'City / District', 'Postal Code', 'Country'
      ], [
        ['LC001', 'Diamond North Glass Company', '311630127', '', '+966 50 123 4567', 'info@diamond.sa', 'Manager', 'Riyadh Street', 'Riyadh', '14327', 'Saudi Arabia'],
        ['LC002', 'Sabathianakis', '', '', '', '', '', 'Al-Ahsa Road', 'Al-Ahsa', '3631', '']
      ]);

      expect(mappedTo('Customer Name')).toBe('company');
      expect(mappedTo('Address Line 1')).toBe('street');
      expect(mappedTo('City / District')).toBe('city');
      expect(mappedTo('Country')).toBe('country');
      expect(mappedTo('Postal Code')).toBe('zipPostalCode');
      expect(mappedTo('Phone')).toBe('phone');
      expect(mappedTo('Email')).toBe('email');

      // Lead Status is not mapped and should NOT block
      expect(wizard.canLeaveMapping).toBeTrue();
      expect(wizard.unmappedRequired.length).toBe(0);

      wizard.step = 2;
      wizard.next();
      expect(wizard.step).toBe(3);
      expect(wizard.validCount).toBe(2);
      expect(wizard.invalidCount).toBe(0);

      const rows = wizard.validRows;
      // First row: compound company name split
      expect(rows[0].company).toBe('Diamond North Glass Company');
      expect(rows[0].firstName).toBe('Diamond');
      expect(rows[0].lastName).toBe('North Glass Company');
      expect(rows[0].leadStatus).toBe('New');
      expect(rows[0].country).toBe('Saudi Arabia');

      // Second row: single word company name fallback & country fallback
      expect(rows[1].company).toBe('Sabathianakis');
      expect(rows[1].firstName).toBe('Sabathianakis');
      expect(rows[1].lastName).toBe('Sabathianakis');
      expect(rows[1].country).toBe('Saudi Arabia');
      expect(rows[1].leadStatus).toBe('New');
    });

    it('splits FullName cleanly into FirstName and LastName', () => {
      load(LEAD_IMPORT_SCHEMA, ['Company', 'Contact Person'], [
        ['Acme Corp', 'John Doe'],
        ['Global Industries', 'Cher']
      ]);

      expect(mappedTo('Company')).toBe('company');
      expect(mappedTo('Contact Person')).toBe('fullName');

      wizard.step = 2;
      wizard.next();
      expect(wizard.step).toBe(3);

      const rows = wizard.validRows;
      expect(rows[0].firstName).toBe('John');
      expect(rows[0].lastName).toBe('Doe');
      expect(rows[1].firstName).toBe('Cher');
      expect(rows[1].lastName).toBe('Cher');
    });
  });
});
