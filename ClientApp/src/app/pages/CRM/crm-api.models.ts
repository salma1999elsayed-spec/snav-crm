import { ProtoTimestamp } from './crm-payload.util';

export interface CrmApiResponse<T> {
  data: T;
}

export interface CrmApiPage<T> {
  items: T[];
  pageInfo: {
    totalItems: number;
    pageIndex?: number;
    pageSize?: number;
  };
}

export interface AccountDto {
  id?: string;
  /**
   * Create only: the user confirmed this is a different company from the accounts that match it.
   * Without it the server refuses an account like an existing one (409). The contract passes it
   * once the gateway's CreateAccountRequest has the field.
   */
  allowDuplicate?: boolean;
  /** The Code of one of the workspace's currencies (Currencies); blank for none. */
  currencyCode?: string | null;
  code?: string;
  // CreateAccountValidator requires this (NotEmpty) — Description is not required and is a
  // separate field; sending only description leaves Name null server-side and 400s.
  name?: string;
  description?: string;
  arabicDescription?: string;
  email?: string;
  phone?: string;
  fax?: string;
  url?: string;
  address?: string;
  cityId?: string | null;
  note?: string;
  accountTypeId?: string | null;
  sectorId?: string | null;
  totalEmployees?: number;
  annualRevenue?: number;
  ownerName?: string;
  boardChairmanName?: string;
  hrdirectorName?: string;
  salesDirectorName?: string;
  chiefExecutiveOfficerName?: string;
  trainingDirectorName?: string;
  serviceSupportDirectorName?: string;
  financialDirectorName?: string;
  itdirectorName?: string;
  operationsDirectorName?: string;
  environment?: string;
  locationOnMap?: string;
  industryId?: string | null;
  accountClassificationId?: string | null;
  accountLifecycleStatusId?: string | null;
  parentAccountId?: string | null;
  /**
   * GET by id only: the account's field history, newest first (AccountResponse History), since the
   * gateway has no RecordHistories route.
   */
  history?: { id: string; field: string; oldValue?: string | null; newValue?: string | null; changedBy?: string; changedAt?: unknown }[];
  /** GET by id (and a feed post's answer) only: the account's Updates feed with comments (AccountResponse Updates). */
  updates?: unknown[];
}

export interface ContactDto {
  id?: string;
  /** The contact's department; sent once the gateway's contract declares it (toContractPayload). */
  department?: string;
  code?: string;
  accountId?: string | null;
  title?: string;
  // The Create/Update command validates these two separately ("'Last Name' must not
  // be empty") even though the read/page projection only returns `fullName` — so both
  // must be sent on write, while `fullName` stays useful for reconstructing them on read.
  firstName?: string;
  lastName?: string;
  fullName?: string;
  email?: string;
  phone?: string;
  phoneExtension?: string;
  fax?: string;
  mobile?: string;
  position?: string;
  /** Not in CreateContactRequest/UpdateContactRequest; the contract drops it from what is sent. */
  reportsTo?: string;
  // Named after the form's fields. Note LeadDto spells the same concepts
  // street/city/stateProvince/country/zipPostalCode, so the backend may prefer that
  // shape for consistency across entities.
  mailingStreet?: string;
  mailingCity?: string;
  mailingState?: string;
  mailingZip?: string;
  mailingCountry?: string;
}

export interface LeadDto {
  id?: string;
  /** The Primary Campaign Source; the empty Guid removes it on an update ("" keeps it). */
  primaryCampaignId?: string;
  code?: string;
  description?: string;
  arabicDescription?: string;
  amount?: number;
  // Read back from the API as a string; sent as a protobuf Timestamp ({ seconds, nanos }).
  expectedCloseDate?: string | ProtoTimestamp;
  note?: string;
  leadSourceId?: string;
  leadStateId?: string;
  currencyId?: string;
  accountId?: string;
  leadTypeId?: string;
  assignTo?: string;
  firstName?: string;
  lastName?: string;
  company?: string;
  salutation?: string;
  title?: string;
  website?: string;
  phone?: string;
  email?: string;
  street?: string;
  city?: string;
  stateProvince?: string;
  country?: string;
  zipPostalCode?: string;
  industry?: string;
  numberOfEmployees?: number;
  annualRevenue?: number;
  emailOptOut?: boolean;
}

export interface OpportunityDto {
  id?: string;
  /** Read only: the main quotation's currency, which the amount is in; empty with no main quotation. */
  currencyCode?: string | null;
  /**
   * Create only: the contact the deal is with, saved by the server as its primary contact role
   * (OpportunityContactRole, IsPrimary) in the same create; the role defaults to Decision Maker.
   */
  primaryContactId?: string;
  primaryContactRole?: string;
  code?: string;
  // A real, required column on the backend, separate from description — but nothing in the
  // UI collects it as its own field, so OpportnitiesService.add()/edit() default it from
  // description, the field the pages actually show as an opportunity's name.
  name?: string;
  description?: string;
  arabicDescription?: string;
  // Read back from the API as a string; sent as a protobuf Timestamp ({ seconds, nanos }).
  expectedCloseDate?: string | ProtoTimestamp;
  note?: string;
  sectorId?: string | null;
  assignTo?: string;
  currencyId?: string | null;
  accountId?: string;
  opportunityStageId?: string | null;
  opportunityTypeId?: string | null;
  closedLostCase?: string;
  closedDate?: string;
  /** The deal value; a converted lead's amount. */
  amount?: number | null;
  probability?: number | null;
  createdBy?: string | null;
  /** Lead Source (Web, Phone Inquiry, ...); blank on update keeps the stored one. */
  leadSource?: string | null;
  /** The price book the deal sells from; blank on update keeps the stored one. */
  priceBookId?: string | null;
  /** The Marketing Campaign the deal is attributed to (Primary Campaign Source); blank on update keeps the stored one. */
  primaryCampaignId?: string | null;
}

export interface ChangeLeadStateDto {
  id: string;
  leadStateId: string;
}

export interface ChangeOpportunityStateDto {
  id: string;
  stateId?: string;
}

export interface ConvertLeadToOpportunityDto {
  id: string;
  addContact?: boolean;
  fullName?: string;
  email?: string;
  phone?: string;
  phoneExtension?: string;
  fax?: string;
  mobile?: string;
  position?: string;
  /**
   * True when the caller has already created the Opportunity and only needs the lead marked
   * converted. The conversion flow creates its own, so without this the server added a second
   * Opportunity for the same deal.
   */
  skipOpportunity?: boolean;
  /** The records the conversion created: the server copies the lead onto them and moves its activities, attachments and campaigns there. */
  accountId?: string;
  contactId?: string;
  opportunityId?: string;
}
