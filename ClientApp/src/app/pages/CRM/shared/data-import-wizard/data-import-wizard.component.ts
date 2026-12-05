import { Component, EventEmitter, Input, Output } from '@angular/core';
import * as XLSX from 'xlsx';
import { importOutcome } from './crm-import.util';
import {
  ImportAction, ImportCommitFn, ImportField, ImportMatchFn, ImportResult, ImportRowError, ImportRowMatch, ImportSchema,
} from './import-schema';

interface MappingRow {
  /** Header text as it appears in the file. */
  csvColumn: string;
  /** Schema field key this column feeds, or '' for "don't import". */
  targetKey: string;
  /** Set when the header names a field its values do not fit, which is why it was left unmapped. */
  note?: string;
}

/** The Data Import Wizard's three actions. */
export const IMPORT_ACTIONS: { value: ImportAction; label: string; hint: string }[] = [
  { value: 'add', label: 'Add new records', hint: 'Rows that match an existing record are skipped, so nothing is duplicated.' },
  { value: 'update', label: 'Update existing records', hint: 'Rows that match an existing record update it. Rows with no match are skipped.' },
  { value: 'upsert', label: 'Add new and update existing records', hint: 'Rows that match update the existing record; the rest are added.' },
];

const GUID_PATTERN = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/** Share of a column's values that must fit a field for auto-mapping to use it. */
const FIT_THRESHOLD = 0.8;

/** Values looked at per column when checking fit. */
const SAMPLE_SIZE = 25;

/** Field types a column's values can prove; plain text proves nothing, so these win a tie. */
const SPECIFIC_TYPES = ['email', 'phone', 'number', 'date', 'url', 'id'];

@Component({
  selector: 'app-data-import-wizard',
  templateUrl: './data-import-wizard.component.html',
  styleUrls: ['./data-import-wizard.component.scss'],
})
export class DataImportWizardComponent {
  /** Which entity is being imported — drives every field list and all copy. */
  @Input() schema!: ImportSchema;

  /** Commits the mapped rows. Supplied by the page as importLeads/importContacts/... */
  @Input() commit!: ImportCommitFn;

  /** Finds the existing record each row matches. Without it every row counts as new. */
  @Input() match?: ImportMatchFn;

  @Input() visible = false;
  @Output() visibleChange = new EventEmitter<boolean>();

  /** Fires after a run so the page can reload its grid. */
  @Output() imported = new EventEmitter<ImportResult>();

  readonly actions = IMPORT_ACTIONS;
  readonly stepLabels = ['Upload', 'Map Fields', 'Validate & Match', 'Done'];

  step = 1;
  fileName = '';
  action: ImportAction = 'add';
  importing = false;

  headers: string[] = [];
  /** Every data row, keyed by the file's own header text. */
  rawRows: Record<string, string>[] = [];
  mappings: MappingRow[] = [];
  parseError = '';

  rowErrors: ImportRowError[] = [];
  validRowIndexes: number[] = [];

  /** One per valid row, in the same order. */
  matches: ImportRowMatch[] = [];
  matching = false;
  matchError = '';

  result: ImportResult | null = null;

  /** Bumped whenever a match check is abandoned, so a late answer is ignored. */
  private matchRun = 0;

  private readonly emailPattern = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
  private readonly phonePattern = /^[0-9+\-\s()]{7,20}$/;
  /** An amount, a count or a percentage: "1,200,000", "$4.50", "35%". */
  private readonly amountPattern = /^[-+]?[$€£¥]?\s?\d[\d,\s]*(\.\d+)?\s?%?$/;

  // ── step 1: file ───────────────────────────────────────────────────────────

  get previewRows(): Record<string, string>[] {
    return this.rawRows.slice(0, 5);
  }

  /** The first row's value for a column, shown as a sample while mapping (blank for an empty file). */
  sampleValue(column: string): string {
    return this.rawRows[0]?.[column] ?? '';
  }

  onFileDrop(event: DragEvent): void {
    event.preventDefault();
    const file = event.dataTransfer?.files?.[0];
    if (file) { this.readFile(file); }
  }

  onDragOver(event: DragEvent): void {
    // Without this the browser navigates to the dropped file instead of firing drop.
    event.preventDefault();
  }

  onFileSelected(event: Event): void {
    const file = (event.target as HTMLInputElement).files?.[0];
    if (file) { this.readFile(file); }
  }

  private readFile(file: File): void {
    this.resetParsed();
    this.fileName = file.name;
    const reader = new FileReader();
    reader.onload = () => {
      try {
        // xlsx reads .csv as well as .xlsx, so one path covers both and we inherit its
        // quoted-comma and encoding handling rather than hand-rolling a CSV parser. Splitting
        // lines on commas is what shifted "1,200,000" into the next column in the old importers.
        const wb = XLSX.read(reader.result, { type: 'binary', cellDates: true });
        const sheet = wb.Sheets[wb.SheetNames[0]];
        const rows = XLSX.utils.sheet_to_json<Record<string, any>>(sheet, { defval: '', raw: false });
        if (!rows.length) {
          this.parseError = 'That file has a header row but no data rows.';
          return;
        }
        this.headers = Object.keys(rows[0]).filter(h => String(h).trim() !== '');
        if (!this.headers.length) {
          this.parseError = 'No column headers were found in the first row.';
          return;
        }
        this.rawRows = rows.map(r => {
          const out: Record<string, string> = {};
          this.headers.forEach(h => { out[h] = String(r[h] ?? '').trim(); });
          return out;
        });
        this.autoMatch();
      } catch {
        this.parseError = 'That file could not be read. Save it as .csv or .xlsx and try again.';
      }
    };
    reader.onerror = () => { this.parseError = 'That file could not be read.'; };
    reader.readAsBinaryString(file);
  }

  // ── step 2: mapping ────────────────────────────────────────────────────────

  private normalize(value: string): string {
    return String(value || '').toLowerCase().replace(/[\s_\-./]/g, '');
  }

  /** A field's label, key and aliases, normalized. */
  private namesOf(f: ImportField): string[] {
    return [f.label, f.key, ...(f.aliases || [])].map(n => this.normalize(n)).filter(Boolean);
  }

  private columnValues(header: string): string[] {
    const values: string[] = [];
    for (const row of this.rawRows) {
      const value = (row[header] || '').trim();
      if (value) { values.push(value); }
      if (values.length === SAMPLE_SIZE) { break; }
    }
    return values;
  }

  private toNumber(value: string): number | null {
    const cleaned = value.replace(/[$€£¥%,\s]/g, '');
    return cleaned && !isNaN(Number(cleaned)) ? Number(cleaned) : null;
  }

  /** Whether one value looks like what the field holds. */
  valueFits(f: ImportField, value: string): boolean {
    const v = value.trim();
    switch (f.type) {
      case 'email': return this.emailPattern.test(v);
      case 'phone': return this.phonePattern.test(v) && v.replace(/\D/g, '').length >= 7;
      case 'number': return this.toNumber(v) !== null;
      case 'date': return this.toNumber(v) === null && !isNaN(new Date(v).getTime());
      case 'url': return !/\s/.test(v) && v.includes('.') && !v.includes('@');
      case 'id': return GUID_PATTERN.test(v);
      // A column of amounts or percentages is not a name, a title or a city. A lookup column is
      // checked against its lookup when the rows are committed. Postal codes can be numeric digits.
      default: return !!f.lookup || f.key === 'zipPostalCode' || f.key === 'postalCode' || !this.amountPattern.test(v);
    }
  }

  /** Whether most of a column's values fit a field. An empty column fits anything. */
  columnFits(f: ImportField, header: string): boolean {
    const values = this.columnValues(header);
    if (!values.length) { return true; }
    return values.filter(v => this.valueFits(f, v)).length / values.length >= FIT_THRESHOLD;
  }

  private typeName(f: ImportField): string {
    switch (f.type) {
      case 'email': return 'email addresses';
      case 'phone': return 'phone numbers';
      case 'number': return 'numbers';
      case 'date': return 'dates';
      case 'url': return 'web addresses';
      case 'id': return 'record ids';
      default: return 'text';
    }
  }

  /**
   * Maps columns to fields by name, but only where the column's values fit the field, so a
   * column of amounts is never mapped to Email however its header reads.
   *
   *   1. A header that is a field's label, key or alias.
   *   2. A header that contains one ("Primary Email Address" -> Email). A field whose values can
   *      be told apart (email, phone, number, date, url, id) beats plain text, then the longer
   *      name wins, so "Company Phone" with phone numbers maps to Phone, not Company.
   */
  private autoMatch(): void {
    const taken = new Set<string>();
    this.mappings = this.headers.map(csvColumn => ({ csvColumn, targetKey: '' }));

    const hasData = (csvCol: string) => this.columnValues(csvCol).length > 0;

    // First pass: exact matches by label, key or alias
    this.mappings.forEach(m => {
      const header = this.normalize(m.csvColumn);
      const named = this.schema.fields.find(f => this.namesOf(f).includes(header));
      if (!named) { return; }
      if (!this.columnFits(named, m.csvColumn)) {
        m.note = `Not mapped to ${named.label}: most of its values are not ${this.typeName(named)}.`;
        return;
      }

      if (!taken.has(named.key)) {
        m.targetKey = named.key;
        taken.add(named.key);
      } else {
        // If already taken, check if the previously mapped column has NO data but this column HAS data
        const prev = this.mappings.find(x => x.targetKey === named.key);
        if (prev && !hasData(prev.csvColumn) && hasData(m.csvColumn)) {
          prev.targetKey = '';
          m.targetKey = named.key;
        }
      }
    });

    // Second pass: fuzzy / substring match for unmapped columns
    this.mappings.filter(m => !m.targetKey && !m.note).forEach(m => {
      const header = this.normalize(m.csvColumn);
      let best: { field: ImportField; score: number } | null = null;
      for (const field of this.schema.fields) {
        if (taken.has(field.key)) { continue; }
        const length = Math.max(0, ...this.namesOf(field).filter(n => n.length >= 4 && header.includes(n)).map(n => n.length));
        if (!length) { continue; }
        const score = (SPECIFIC_TYPES.includes(field.type || '') ? 1000 : 0) + length;
        if (score > (best?.score ?? 0) && this.columnFits(field, m.csvColumn)) { best = { field, score }; }
      }
      if (best) {
        m.targetKey = best.field.key;
        taken.add(best.field.key);
      }
    });
  }

  /** A warning for a column mapped by hand to a field its values do not fit. */
  mappingWarning(m: MappingRow): string {
    const f = this.field(m.targetKey);
    return f && !this.columnFits(f, m.csvColumn) ? `Most values in this column are not ${this.typeName(f)}.` : '';
  }

  get targetOptions(): { label: string; value: string }[] {
    return [
      { label: '-- Do not import --', value: '' },
      ...this.schema.fields.map(f => ({ label: f.label + (f.required ? ' *' : ''), value: f.key })),
    ];
  }

  field(key: string): ImportField | undefined {
    return this.schema.fields.find(f => f.key === key);
  }

  /** A field mapped to more than one column would silently overwrite itself. */
  get duplicateTargets(): string[] {
    const seen = new Set<string>();
    const dupes = new Set<string>();
    this.mappings.filter(m => m.targetKey).forEach(m => {
      if (seen.has(m.targetKey)) { dupes.add(m.targetKey); } else { seen.add(m.targetKey); }
    });
    return [...dupes];
  }

  isMandatoryFieldMapped(fieldName: string): boolean {
    const norm = (s: string) => s.toLowerCase().replace(/[\s_\-./]/g, '');
    const mapped = this.mappings.filter(m => !!m.targetKey).map(m => norm(m.targetKey));
    if (fieldName === 'Company') {
      return mapped.includes('company') || mapped.includes('accountname');
    }
    if (fieldName === 'Name') {
      return mapped.includes('fullname') || mapped.includes('lastname') || mapped.includes('firstname') || mapped.includes('name');
    }
    return mapped.includes(norm(fieldName));
  }

  canProceedToStep3(): boolean {
    if (this.duplicateTargets.length > 0) {
      return false;
    }
    if (this.schema.entity === 'Leads') {
      // Do not block Next button if Lead Status is unmapped; mark it to use system default
      return this.isMandatoryFieldMapped('Company') || this.isMandatoryFieldMapped('Name');
    }
    return this.unmappedRequired.length === 0;
  }

  get unmappedRequired(): ImportField[] {
    const mapped = new Set(this.mappings.map(m => m.targetKey).filter(Boolean));
    return this.schema.fields.filter(f => {
      // Lead Status is never blocking
      if (f.key === 'leadStatus') {
        return false;
      }
      if (this.schema.entity === 'Leads') {
        // If Company is mapped, Last Name is not blocking as it falls back to Company
        if (f.key === 'lastName' && (mapped.has('company') || mapped.has('fullName'))) {
          return false;
        }
        // If Name is mapped, Company is not blocking as it falls back to Name
        if (f.key === 'company' && (mapped.has('fullName') || mapped.has('lastName') || mapped.has('firstName'))) {
          return false;
        }
      }
      return f.required && !mapped.has(f.key);
    });
  }

  /** Mapped columns the backend has nowhere to store — surfaced, not blocked. */
  get mappedNotPersisted(): ImportField[] {
    const mapped = new Set(this.mappings.map(m => m.targetKey).filter(Boolean));
    return this.schema.fields.filter(f => f.notPersisted && mapped.has(f.key));
  }

  get canLeaveMapping(): boolean {
    return this.canProceedToStep3();
  }

  isDuplicate(key: string): boolean {
    return !!key && this.duplicateTargets.includes(key);
  }

  // ── step 3: validation ─────────────────────────────────────────────────────

  /**
   * Rows keyed by schema field key rather than by the file's header text. `__row` is the row's
   * number in the spreadsheet, so messages name the row the user can find.
   */
  get mappedRows(): any[] {
    const active = this.mappings.filter(m => m.targetKey);
    return this.rawRows.map((raw, i) => {
      const out: any = { __row: i + 2 };
      active.forEach(m => { out[m.targetKey] = raw[m.csvColumn]; });

      if (this.schema.entity === 'Leads') {
        // 1. Lead Status fallback
        if (!out.leadStatus || !String(out.leadStatus).trim()) {
          out.leadStatus = 'New';
          out.defaultStatus = 'New';
        }

        // 2. Country fallback
        if (!out.country || !String(out.country).trim()) {
          out.country = 'Saudi Arabia';
        }

        // 3. Contact Name vs Full Name parsing
        if (out.fullName && String(out.fullName).trim()) {
          const parts = String(out.fullName).trim().split(/\s+/);
          if (!out.firstName) {
            out.firstName = parts[0] || 'Unknown';
          }
          if (!out.lastName) {
            out.lastName = parts.length > 1 ? parts.slice(1).join(' ') : (parts[0] || 'Unknown');
          }
        }

        // Fallback from Company name if no dedicated contact name exists
        if ((!out.lastName || out.lastName === 'Unknown') && out.company && String(out.company).trim()) {
          const compParts = String(out.company).trim().split(/\s+/);
          if (!out.firstName || out.firstName === 'Unknown') {
            out.firstName = compParts[0] || String(out.company).trim();
          }
          out.lastName = compParts.length > 1 ? compParts.slice(1).join(' ') : (compParts[0] || String(out.company).trim());
        }

        // If Company is missing but FullName or Name was provided
        if ((!out.company || !String(out.company).trim()) && (out.fullName || out.firstName || out.lastName)) {
          out.company = (out.fullName || `${out.firstName || ''} ${out.lastName || ''}`).trim();
        }

        if (!out.firstName) {
          out.firstName = out.company || 'Unknown';
        }
        if (!out.lastName) {
          out.lastName = out.company || 'Unknown';
        }
      }

      return out;
    });
  }

  get validRows(): any[] {
    const all = this.mappedRows;
    return this.validRowIndexes.map(i => all[i]);
  }

  get previewValidRows(): any[] {
    return this.validRows.slice(0, 5);
  }

  private validateValue(f: ImportField, value: string): string | null {
    const v = (value || '').trim();
    if (!v) { return f.required ? `${f.label} is required.` : null; }
    if (f.maxLength && v.length > f.maxLength) {
      return `${f.label} is longer than ${f.maxLength} characters.`;
    }
    switch (f.type) {
      case 'email':
        return this.emailPattern.test(v) ? null : `"${v}" is not a valid email address.`;
      case 'phone':
        return this.phonePattern.test(v) ? null : `"${v}" is not a valid phone number.`;
      case 'number':
        // Thousands separators, currency signs and % are normal in exported spreadsheets.
        return this.toNumber(v) === null ? `${f.label} must be a number.` : null;
      case 'date':
        return isNaN(new Date(v).getTime()) ? `"${v}" is not a date we can read.` : null;
      case 'url':
        return v.length > 200 ? `${f.label} is too long.` : null;
      case 'id':
        return GUID_PATTERN.test(v) ? null : `"${v}" is not a record id.`;
      default:
        return null;
    }
  }

  validate(): void {
    this.rowErrors = [];
    this.validRowIndexes = [];
    const active = this.mappings.filter(m => m.targetKey);
    this.mappedRows.forEach((row, i) => {
      const errorsBefore = this.rowErrors.length;
      active.forEach(m => {
        const f = this.field(m.targetKey);
        if (!f) { return; }
        const msg = this.validateValue(f, row[m.targetKey]);
        // +2: the header occupies row 1, and the user counts from 1.
        if (msg) { this.rowErrors.push({ row: i + 2, field: f.label, message: msg }); }
      });
      // Required fields that were mapped but blank still have to fail the row.
      this.schema.fields.filter(f => f.required).forEach(f => {
        if (f.key === 'leadStatus') { return; }
        if (this.schema.entity === 'Leads' && f.key === 'lastName' && row['company']) { return; }
        if (this.schema.entity === 'Leads' && f.key === 'company' && (row['lastName'] || row['fullName'])) { return; }

        if (!String(row[f.key] || '').trim() &&
          !this.rowErrors.some(e => e.row === i + 2 && e.field === f.label)) {
          this.rowErrors.push({ row: i + 2, field: f.label, message: `${f.label} is required.` });
        }
      });
      if (this.rowErrors.length === errorsBefore) { this.validRowIndexes.push(i); }
    });
  }

  get validCount(): number { return this.validRowIndexes.length; }
  get invalidCount(): number { return this.rawRows.length - this.validRowIndexes.length; }
  get shownErrors(): ImportRowError[] { return this.rowErrors.slice(0, 50); }

  // ── step 3: matching ───────────────────────────────────────────────────────

  /** Looks up the existing record each valid row matches. */
  findMatches(): void {
    const run = ++this.matchRun;
    const rows = this.validRows;
    this.matchError = '';
    this.matches = rows.map(() => ({ existingId: null }));
    if (!this.match || !rows.length) {
      this.matching = false;
      return;
    }
    this.matching = true;
    this.match(rows).subscribe({
      next: matches => {
        if (run !== this.matchRun) { return; }
        this.matches = rows.map((_, i) => matches[i] ?? { existingId: null });
        this.matching = false;
      },
      error: () => {
        if (run !== this.matchRun) { return; }
        this.matchError = `Existing ${this.schema.entity.toLowerCase()} could not be checked, so every row counts as new. `
          + 'Adding them may create duplicates.';
        this.matching = false;
      },
    });
  }

  get matchRulesText(): string {
    const rules = this.schema?.matchRules || [];
    return rules.length > 1 ? `${rules.slice(0, -1).join(', ')} or ${rules[rules.length - 1]}` : (rules[0] || '');
  }

  get matchedCount(): number { return this.matches.filter(m => m.existingId).length; }
  get repeatedCount(): number { return this.matches.filter(m => m.duplicateOf !== undefined).length; }
  get ambiguousCount(): number { return this.matches.filter(m => !!m.ambiguous).length; }
  get newCount(): number {
    return this.matches.filter(m => !m.existingId && m.duplicateOf === undefined && !m.ambiguous).length;
  }

  /** What the chosen action will do with the valid rows. */
  get plan(): { add: number; update: number; skip: number } {
    const plan = { add: 0, update: 0, skip: 0 };
    this.validRowIndexes.forEach((_, i) => { plan[importOutcome(this.matches[i], this.action)]++; });
    return plan;
  }

  get importCount(): number {
    const plan = this.plan;
    return plan.add + plan.update;
  }

  // ── step 4: commit ─────────────────────────────────────────────────────────

  runImport(): void {
    if (this.importing || this.matching || !this.importCount) { return; }
    this.importing = true;
    const rows = this.validRows;
    this.commit(rows, this.action, this.matches).subscribe({
      next: (res) => {
        // Rows that never left the browser are skipped, not failed.
        this.result = { ...res, skipped: res.skipped + this.invalidCount };
        this.importing = false;
        this.step = 4;
      },
      error: () => {
        this.result = {
          imported: 0, updated: 0, skipped: this.invalidCount, failed: rows.length,
          errors: ['The import request failed. No rows were saved.'],
        };
        this.importing = false;
        this.step = 4;
      },
    });
  }

  // ── navigation ─────────────────────────────────────────────────────────────

  /** Upload -> Map Fields -> Validate & Match -> Done. */
  next(): void {
    if (this.step === 1) {
      if (this.rawRows.length) { this.step = 2; }
      return;
    }
    if (this.step === 2) {
      if (!this.canLeaveMapping) { return; }
      this.validate();
      this.step = 3;
      this.findMatches();
      return;
    }
    if (this.step === 3) { this.runImport(); }
  }

  back(): void {
    if (this.step <= 1 || this.step >= 4 || this.importing) { return; }
    if (this.step === 3) {
      // A match still running belongs to the mapping being left.
      this.matchRun++;
      this.matching = false;
    }
    this.step--;
  }

  close(): void {
    const res = this.result;
    this.visible = false;
    this.visibleChange.emit(false);
    // Emit after closing so the page reloads against a dismissed dialog.
    if (res && (res.imported > 0 || res.updated > 0)) { this.imported.emit(res); }
    this.reset();
  }

  private resetParsed(): void {
    this.headers = [];
    this.rawRows = [];
    this.mappings = [];
    this.parseError = '';
    this.rowErrors = [];
    this.validRowIndexes = [];
    this.matches = [];
    this.matchError = '';
    this.matching = false;
    this.matchRun++;
  }

  private reset(): void {
    this.resetParsed();
    this.step = 1;
    this.fileName = '';
    this.action = 'add';
    this.result = null;
    this.importing = false;
  }
}
