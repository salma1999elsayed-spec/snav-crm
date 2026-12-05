import { GUID_PATTERN } from '../../crm-payload.util';

/** The records a server activity is linked to (its LeadId, ContactId, AccountId, OpportunityId, CaseId). */
export interface ActivityOriginLinks {
  leadId?: string;
  contactId?: string;
  accountId?: string;
  opportunityId?: string;
  caseId?: string;
}

/** The record page a timeline is on. */
export type OriginPage = 'lead' | 'contact' | 'account' | 'opportunity';

/** How a card heads its origin: "Origin" for a converted lead's history, "Source" for the rest. */
export function originHeading(origin: string | null | undefined): 'Origin' | 'Source' {
  return (origin || '').startsWith('Converted Lead') ? 'Origin' : 'Source';
}

const PAGE_LABEL: Record<OriginPage, string> = { lead: 'Lead', contact: 'Contact', account: 'Account', opportunity: 'Opportunity' };

/** A server row's links: the ids it carries (an empty or zero Guid is none). */
export function originLinksOf(row: any): ActivityOriginLinks {
  const id = (v: unknown) => {
    const text = typeof v === 'string' ? v : (v as any)?.id;
    return typeof text === 'string' && GUID_PATTERN.test(text) && !/^0{8}-/.test(text) ? text : undefined;
  };
  return {
    leadId: id(row?.leadId), contactId: id(row?.contactId), accountId: id(row?.accountId),
    opportunityId: id(row?.opportunityId), caseId: id(row?.caseId),
  };
}

/**
 * Where an activity on a timeline was logged. One logged on a lead is "Converted Lead - <name>" on
 * the records the lead became: conversion links the same row to them (the lead keeps it too), so
 * nothing is copied. Otherwise the most specific record it is on: an opportunity, a contact, an
 * account or a case. One the page has just logged, not read back yet, is the page's own.
 *
 * On an account, one rolled up from its contacts or opportunities says so with the record's name:
 * "Contact Activity - <name>", "Opportunity Activity - <name>" (rolls them up to the account).
 *
 * The server keeps no "logged on" field, so a task logged on an account page with a contact picked
 * as its Name reads as the contact's.
 */
export function activityOrigin(links: ActivityOriginLinks | undefined, page: OriginPage, leadName: (id: string) => string,
  recordName?: (kind: 'contact' | 'opportunity', id: string) => string): string {
  if (!links) { return PAGE_LABEL[page]; }
  if (links.leadId) { return page === 'lead' ? 'Lead' : `Converted Lead - ${leadName(links.leadId) || 'Lead'}`; }
  const rolledUp = (kind: 'contact' | 'opportunity', id: string, label: string) => {
    const name = recordName?.(kind, id) || '';
    return `${label} Activity${name ? ` - ${name}` : ''}`;
  };
  if (links.opportunityId) { return page === 'account' ? rolledUp('opportunity', links.opportunityId, 'Opportunity') : 'Opportunity'; }
  if (links.contactId) { return page === 'account' ? rolledUp('contact', links.contactId, 'Contact') : 'Contact'; }
  if (links.accountId) { return 'Account'; }
  if (links.caseId) { return 'Case'; }
  return PAGE_LABEL[page];
}
