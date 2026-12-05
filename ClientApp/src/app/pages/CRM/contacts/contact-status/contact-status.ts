import { serverTimestamp } from '../../crm-payload.util';
import { Deactivation, deactivationOf } from '../../shared/activation/record-activation.service';

/** A contact's status (ContactStatusChange on the server). */
export const CONTACT_STATUSES = ['Active', 'Inactive', 'Left Company'] as const;
export type ContactStatus = typeof CONTACT_STATUSES[number];

export const CONTACT_STATUS_OPTIONS = CONTACT_STATUSES.map(s => ({ label: s, value: s }));

/** Why a contact is Inactive or Left Company: the Reason the Change Contact Status dialog requires. */
const STATUS_REASONS: Record<ContactStatus, readonly string[]> = {
  Active: [],
  Inactive: ['Wrong or outdated details', 'Duplicate', 'Asked not to be contacted', 'Other'],
  'Left Company': ['Left the company', 'Changed role', 'Company restructuring', 'Other'],
};

/** What each status means, under the Contact Status field. */
export const CONTACT_STATUS_DESCRIPTIONS: Record<ContactStatus, string> = {
  Active: 'Currently available as an active contact',
  Inactive: 'Kept with its history, but not to be contacted',
  'Left Company': 'No longer works at this account; kept with its history',
};

/** The reason is kept up to 250 characters, the optional details up to 500 (ContactStatusChange). */
export const STATUS_REASON_MAX = 250;
export const STATUS_DETAILS_MAX = 500;

export function contactStatusReasons(status: ContactStatus | null | undefined): string[] {
  return [...(status ? STATUS_REASONS[status] : [])];
}

/** The status a row carries, spelled as the server stores it; anything unknown or blank is Active. */
export function contactStatusOf(value: unknown): ContactStatus {
  const compact = typeof value === 'string' ? value.replace(/[\s_]/g, '').toLowerCase() : '';
  return CONTACT_STATUSES.find(s => s.replace(/\s/g, '').toLowerCase() === compact) ?? 'Active';
}

/** The quick filter above the contacts table. Active is the default view, as before. */
export type ContactStatusFilter = 'All' | ContactStatus;
export const CONTACT_STATUS_FILTER_OPTIONS: { label: string; value: ContactStatusFilter }[] = [
  { label: 'Active', value: 'Active' },
  { label: 'Inactive', value: 'Inactive' },
  { label: 'Left Company', value: 'Left Company' },
  { label: 'All statuses', value: 'All' },
];

export function matchesStatusFilter(status: unknown, filter: ContactStatusFilter): boolean {
  return filter === 'All' || contactStatusOf(status) === filter;
}

/** What a page shows of a contact's status: the status, why and since when, and its last change. */
export interface ContactStatusFields {
  status: ContactStatus;
  deactivation: Deactivation | null;
  /** ISO timestamp, or null when the server has not said. */
  lastModified: string | null;
}

/**
 * A contact's status from its server row (ContactResponse.Status, DeactivationReason, DeactivatedAt,
 * DeactivatedBy, StatusDetails, LastModifiedAt). Nothing of it is kept on the device.
 */
export function contactStatusFields(dto: any): ContactStatusFields {
  const status = contactStatusOf(dto?.status);
  return { status, deactivation: deactivationOf(dto, status === 'Active'), lastModified: serverTimestamp(dto?.lastModifiedAt) ?? null };
}
