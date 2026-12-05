import { Observable } from 'rxjs';

/**
 * Drives client-side validation in step 3 and the value checks auto-mapping runs. Kept
 * deliberately small — anything more specific belongs in the entity's own service, which is
 * what actually builds the DTO. `id` is a record id (a Guid).
 */
export type ImportFieldType = 'string' | 'email' | 'phone' | 'number' | 'date' | 'url' | 'id';

/**
 * Names a lookup the importer must resolve a CSV label against (e.g. the text
 * "Website" in a Lead Source column has to become that lookup row's Guid). Each
 * entity's import method supplies the lists; see CrmImportLookups.
 */
export type ImportLookupName =
  | 'leadType' | 'leadSource' | 'leadState'
  | 'accountType' | 'sector' | 'account'
  | 'opportunityStage';

export interface ImportField {
  /** Key the mapped row is written under, and what the entity's import method reads. */
  key: string;
  label: string;
  required?: boolean;
  type?: ImportFieldType;
  maxLength?: number;
  /** Extra header spellings accepted by auto-match, beyond the label and key. */
  aliases?: string[];
  /** CSV text is matched against this lookup's labels (or ids) and stored as its id. */
  lookup?: ImportLookupName;
  /**
   * Set when the column can be mapped and validated but the current backend contract
   * has nowhere to put it. The wizard still accepts it, warns in the mapping and
   * summary steps, and the entity's import method drops it before sending — an
   * unknown field fails protobuf model binding and 400s the whole row.
   */
  notPersisted?: string;
}

export interface ImportSchema {
  /** Plural entity name, used in copy: "12 leads imported". */
  entity: string;
  singular: string;
  fields: ImportField[];
  /**
   * The values a row is matched on to find an existing record, in the order they are tried,
   * as the user sees them ("Email", "Phone"). The entity's match method applies them.
   */
  matchRules: string[];
}

export interface ImportRowError {
  /** 1-based row number as the user sees it in their spreadsheet (header is row 1). */
  row: number;
  field: string;
  message: string;
}

export interface ImportResult {
  imported: number;
  updated: number;
  skipped: number;
  failed: number;
  errors: string[];
  /** Why rows were skipped: a match under "Add new records", no match under "Update existing records", a repeat in the file. */
  notes?: string[];
}

/**
 * What an import does with its rows, as in a standard data import wizard:
 *   add    — Add new records: rows that match an existing record are skipped.
 *   update — Update existing records: rows that match update it; the rest are skipped.
 *   upsert — Add new and update existing records.
 */
export type ImportAction = 'add' | 'update' | 'upsert';

/** The existing record one import row matches, or why it cannot be used. */
export interface ImportRowMatch {
  existingId: string | null;
  /** The rule that matched, e.g. "Email". */
  matchedOn?: string;
  /** Set when the value matches this many existing records: the row is skipped rather than guess. */
  ambiguous?: number;
  /** Index of an earlier row in the same import with the same value: this row is skipped. */
  duplicateOf?: number;
}

/** Resolved lookup lists handed to an entity's import method. */
export type CrmImportLookups = Partial<Record<ImportLookupName, { label: string; value: string }[]>>;

/** Finds the existing record each mapped, valid row matches. Implemented by matchLeads/matchContacts/... */
export type ImportMatchFn = (rows: any[]) => Observable<ImportRowMatch[]>;

/**
 * What a page hands the wizard: takes the mapped, validated rows and commits them with the
 * chosen action. `matches` are the ones the wizard showed; without them the method finds its own.
 * Implemented by importLeads/importContacts/importAccounts/importOpportunities.
 */
export type ImportCommitFn = (rows: any[], action: ImportAction, matches?: ImportRowMatch[]) => Observable<ImportResult>;

// ─────────────────────────────────────────────────────────────────────────────
// Schemas
//
// `notPersisted` below is not a TODO — it is what the DTOs in crm-api.models.ts
// actually carry today. Marking a field here is what stops the importer from
// sending a column the backend cannot bind.
// ─────────────────────────────────────────────────────────────────────────────

export const LEAD_IMPORT_SCHEMA: ImportSchema = {
  entity: 'Leads',
  singular: 'lead',
  matchRules: ['Email', 'Phone'],
  fields: [
    {
      key: 'company', label: 'Company', required: true, type: 'string', maxLength: 100,
      aliases: ['company name', 'customer name', 'customer', 'account name', 'organisation', 'organization', 'client'],
    },
    {
      key: 'fullName', label: 'Contact Name', type: 'string', maxLength: 80,
      aliases: ['contact person', 'contact name', 'full name', 'contact', 'name'],
    },
    { key: 'firstName', label: 'First Name', type: 'string', maxLength: 40, aliases: ['first name', 'given name'] },
    { key: 'lastName', label: 'Last Name', type: 'string', maxLength: 40, aliases: ['surname', 'family name', 'last name'] },
    {
      key: 'phone', label: 'Phone', type: 'phone',
      aliases: ['phone number', 'mobile', 'cell', 'telephone', 'contact no', 'phone 1'],
    },
    { key: 'email', label: 'Email', type: 'email', aliases: ['email address', 'e-mail', 'mail'] },
    {
      key: 'street', label: 'Address', type: 'string', maxLength: 255,
      aliases: ['address line 1', 'address', 'street', 'location', 'address line 2'],
    },
    { key: 'city', label: 'City', type: 'string', maxLength: 100, aliases: ['city / district', 'city/district', 'district', 'town'] },
    { key: 'zipPostalCode', label: 'Postal Code', type: 'string', maxLength: 50, aliases: ['postal code', 'zip', 'zipcode', 'p.o.box', 'p.o. box', 'po box'] },
    { key: 'country', label: 'Country', type: 'string', maxLength: 100, aliases: ['nation'] },
    {
      key: 'leadStatus', label: 'Lead Status', required: false, type: 'string', lookup: 'leadState',
      aliases: ['lead status', 'status', 'state'],
      notPersisted: 'Lead status is applied through the separate state-change endpoint, not the create payload, so it is validated here but not sent.',
    },
    { key: 'title', label: 'Title', type: 'string', maxLength: 100, aliases: ['job title', 'position', 'job'] },
    { key: 'leadSource', label: 'Lead Source', type: 'string', lookup: 'leadSource', aliases: ['source'] },
    { key: 'industry', label: 'Industry', type: 'string', maxLength: 100, aliases: ['sector'] },
  ],
};

export const CONTACT_IMPORT_SCHEMA: ImportSchema = {
  entity: 'Contacts',
  singular: 'contact',
  matchRules: ['Contact ID', 'Email', 'Name'],
  fields: [
    { key: 'recordId', label: 'Contact ID', type: 'id', aliases: ['id', 'record id'] },
    { key: 'firstName', label: 'First Name', type: 'string', maxLength: 40 },
    { key: 'lastName', label: 'Last Name', required: true, type: 'string', maxLength: 40, aliases: ['surname', 'family name'] },
    // An account's name or its id: the import resolves either against the accounts lookup.
    { key: 'accountName', label: 'Account Name', required: true, type: 'string', lookup: 'account', aliases: ['account', 'account id', 'company', 'company name'] },
    { key: 'title', label: 'Title', type: 'string', maxLength: 100, aliases: ['job title'] },
    { key: 'email', label: 'Email', type: 'email', aliases: ['email address', 'e-mail'] },
    { key: 'phone', label: 'Phone', type: 'phone', aliases: ['phone number', 'mobile', 'telephone'] },
    { key: 'reportsTo', label: 'Reports To', type: 'string', maxLength: 100, aliases: ['manager'] },
    { key: 'mailingStreet', label: 'Mailing Street', type: 'string', maxLength: 255, aliases: ['street'] },
    { key: 'mailingCity', label: 'Mailing City', type: 'string', maxLength: 100, aliases: ['city'] },
    { key: 'mailingCountry', label: 'Mailing Country', type: 'string', maxLength: 100, aliases: ['country'] },
  ],
};

export const ACCOUNT_IMPORT_SCHEMA: ImportSchema = {
  entity: 'Accounts',
  singular: 'account',
  matchRules: ['Account ID', 'Name', 'Email'],
  fields: [
    { key: 'recordId', label: 'Account ID', type: 'id', aliases: ['id', 'record id'] },
    // AccountDto carries the account name in `description`; the mapper handles that.
    { key: 'accountName', label: 'Account Name', required: true, type: 'string', maxLength: 100, aliases: ['account', 'name', 'company', 'company name'] },
    { key: 'email', label: 'Email', type: 'email', aliases: ['email address', 'e-mail'] },
    { key: 'industry', label: 'Industry', type: 'string', lookup: 'sector', aliases: ['sector'] },
    { key: 'type', label: 'Type', type: 'string', lookup: 'accountType', aliases: ['account type'] },
    { key: 'phone', label: 'Phone', type: 'phone', aliases: ['phone number', 'telephone'] },
    { key: 'website', label: 'Website', type: 'url', aliases: ['url', 'web'] },
    { key: 'annualRevenue', label: 'Annual Revenue', type: 'number', aliases: ['revenue'] },
    { key: 'billingStreet', label: 'Billing Street', type: 'string', maxLength: 255, aliases: ['street', 'address'] },
    { key: 'billingCity', label: 'Billing City', type: 'string', maxLength: 100, aliases: ['city'] },
    {
      key: 'billingCountry', label: 'Billing Country', type: 'string', maxLength: 100, aliases: ['country'],
      notPersisted: 'AccountDto has no country field, so this column is validated but not sent.',
    },
  ],
};

export const OPPORTUNITY_IMPORT_SCHEMA: ImportSchema = {
  entity: 'Opportunities',
  singular: 'opportunity',
  matchRules: ['Opportunity ID', 'Name'],
  fields: [
    { key: 'recordId', label: 'Opportunity ID', type: 'id', aliases: ['id', 'record id'] },
    // OpportunityDto carries the name in `description`, like AccountDto.
    { key: 'opportunityName', label: 'Opportunity Name', required: true, type: 'string', maxLength: 100, aliases: ['name', 'opportunity'] },
    { key: 'accountName', label: 'Account Name', required: true, type: 'string', lookup: 'account', aliases: ['account', 'account id', 'company'] },
    { key: 'stageName', label: 'Stage', required: true, type: 'string', lookup: 'opportunityStage', aliases: ['stage name', 'opportunity stage'] },
    { key: 'closeDate', label: 'Close Date', required: true, type: 'date', aliases: ['expected close date', 'close'] },
    { key: 'amount', label: 'Amount', type: 'number', aliases: ['value', 'deal size'] },
    { key: 'probability', label: 'Probability (%)', type: 'number', aliases: ['probability', 'win probability'] },
    { key: 'leadSource', label: 'Lead Source', type: 'string', aliases: ['source'] },
  ],
};
