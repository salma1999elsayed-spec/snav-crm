/**
 * The lead status lifecycle, shared by the Leads list, the lead's own page, the row hover bar
 * and the New / Edit form so they all read a status the same way.
 *
 *   New ─▶ Contacted ─▶ Nurturing ─▶ Closed ─┬─ Converted    (terminal: reached only by Convert)
 *    (open)  (working)    (working)          └─ Unqualified  (can be reopened)
 *
 * - A lead starts New. The first call, email, task or meeting moves it to Contacted.
 * - Any open status can be chosen at any time, forwards or back.
 * - Unqualified closes the lead without converting it, with a reason; choosing an open status
 *   reopens it.
 * - Converted is never chosen. Converting the lead sets it, together with the Account, Contact
 *   and Opportunity the lead became, and the lead is read-only from then on. A tenant without a
 *   "Converted" state stores it as Qualified, so Qualified reads Converted.
 */

export type LeadStatusPhase = 'new' | 'working' | 'unqualified' | 'converted';

const NEW_NAMES = ['new', 'open', 'open - not contacted', 'new state'];
const UNQUALIFIED_NAMES = ['unqualified', 'closed - not converted'];
const CONVERTED_NAMES = ['converted', 'qualified', 'closed - converted'];

/** The open statuses in lifecycle order; a tenant status of its own goes after them. */
const OPEN_ORDER = ['new', 'open', 'open - not contacted', 'new state', 'contacted', 'working', 'working - contacted', 'nurturing'];

/** The amount and close date a lead needs before it moves to an advanced status. */
export const ADVANCED_FIELDS: readonly { key: 'amount' | 'expectedCloseDate'; label: string }[] = [
  { key: 'amount', label: 'Amount' },
  { key: 'expectedCloseDate', label: 'Expected Close Date' },
];

function norm(status: string | null | undefined): string {
  return (status || '').trim().toLowerCase();
}

/** What a status means in the lifecycle. A tenant status of its own is a working one. */
export function leadStatusPhase(status: string | null | undefined): LeadStatusPhase {
  const name = norm(status);
  if (!name || NEW_NAMES.includes(name)) { return 'new'; }
  if (UNQUALIFIED_NAMES.includes(name)) { return 'unqualified'; }
  if (CONVERTED_NAMES.includes(name)) { return 'converted'; }
  return 'working';
}

/**
 * A lead is converted when its conversion flag says so. Only a lead that carries no flag at all
 * is read from its status. A lead flagged not converted that still reads Qualified was moved
 * there by hand before Converted could only be reached by converting; it can still be converted,
 * so it is not locked as if it had been.
 */
export function isLeadConverted(lead: { isConverted?: boolean; status?: string | null } | null | undefined): boolean {
  if (typeof lead?.isConverted === 'boolean') { return lead.isConverted; }
  return leadStatusPhase(lead?.status) === 'converted';
}

/** A lead moved to Qualified by hand and never converted: all open steps are behind it, Convert is next. */
export function isReadyToConvert(lead: { isConverted?: boolean; status?: string | null } | null | undefined): boolean {
  return !isLeadConverted(lead) && leadStatusPhase(lead?.status) === 'converted';
}

export function isLeadUnqualified(lead: { isConverted?: boolean; status?: string | null } | null | undefined): boolean {
  return !isLeadConverted(lead) && leadStatusPhase(lead?.status) === 'unqualified';
}

/** The phase of a lead, the conversion flag included. */
export function leadPhase(lead: { isConverted?: boolean; status?: string | null } | null | undefined): LeadStatusPhase {
  if (isLeadConverted(lead)) { return 'converted'; }
  return isReadyToConvert(lead) ? 'working' : leadStatusPhase(lead?.status);
}

/** The label a status shows everywhere: a converted lead always reads "Converted". */
export function leadStatusLabel(lead: { isConverted?: boolean; status?: string | null } | null | undefined): string {
  if (isLeadConverted(lead)) { return 'Converted'; }
  return (lead?.status || '').trim() || 'New';
}

/** The statuses a person can choose: every open one and Unqualified. Converted is set by Convert only. */
export function selectableLeadStatuses(statuses: readonly (string | null | undefined)[]): string[] {
  return uniqueStatuses(statuses).filter(s => leadStatusPhase(s) !== 'converted');
}

/** The open statuses (New, Contacted, Nurturing and any of the tenant's own), in lifecycle order. */
export function openLeadStatuses(statuses: readonly (string | null | undefined)[]): string[] {
  const rank = (s: string) => {
    const i = OPEN_ORDER.indexOf(norm(s));
    return i < 0 ? OPEN_ORDER.length : i;
  };
  return uniqueStatuses(statuses)
    .filter(s => { const p = leadStatusPhase(s); return p === 'new' || p === 'working'; })
    .map((s, i) => ({ s, i }))
    .sort((a, b) => rank(a.s) - rank(b.s) || a.i - b.i)
    .map(x => x.s);
}

/** The tenant's own spelling of a phase's status, e.g. its "Unqualified" or its "Contacted". */
export function tenantStatusNamed(statuses: readonly (string | null | undefined)[], ...names: string[]): string | undefined {
  const wanted = names.map(norm);
  return uniqueStatuses(statuses).find(s => wanted.includes(norm(s)));
}

/** The status a lead moves to when it is first contacted, or undefined when it is past New. */
export function contactedStatusFor(
  lead: { isConverted?: boolean; status?: string | null } | null | undefined,
  statuses: readonly (string | null | undefined)[],
): string | undefined {
  if (leadPhase(lead) !== 'new') { return undefined; }
  return tenantStatusNamed(statuses, 'Contacted', 'Working - Contacted', 'Working');
}

/** True for the status that asks for an amount and close date first: the last open one (Nurturing). */
export function isAdvancedStatus(status: string | null | undefined): boolean {
  return norm(status) === 'nurturing';
}

/** The fields a lead is missing before it can move to `target` (or be converted, with `target` null). */
export function missingAdvancedFields(
  lead: { amount?: unknown; expectedCloseDate?: unknown } | null | undefined,
  target: string | null,
): { key: 'amount' | 'expectedCloseDate'; label: string }[] {
  if (target !== null && !isAdvancedStatus(target)) { return []; }
  return ADVANCED_FIELDS.filter(f => {
    const value = lead?.[f.key];
    return value === null || value === undefined || value === '' || (f.key === 'amount' && !(Number(value) > 0));
  });
}

function uniqueStatuses(statuses: readonly (string | null | undefined)[]): string[] {
  const seen = new Set<string>();
  return statuses
    .map(s => (s || '').trim())
    .filter(s => !!s && s !== '--None--' && !seen.has(s.toLowerCase()) && !!seen.add(s.toLowerCase()));
}
