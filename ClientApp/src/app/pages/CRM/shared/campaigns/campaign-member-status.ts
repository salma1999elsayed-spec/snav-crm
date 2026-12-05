/**
 * Campaign types and the member statuses each one uses: an email campaign's
 * members are Sent, Opened and Clicked, a webinar's are Invited, Registered and Attended. Each
 * type also says which of its statuses count as a response, for "Responses in Campaign".
 */

/** The campaign types the forms offer. */
export const CAMPAIGN_TYPES = [
  'Webinar', 'Email', 'Advertisement', 'Event', 'Seminar / Conference', 'Telemarketing',
  'Banner Ads', 'Direct Mail', 'Public Relations', 'Referral Program', 'Other',
];

/** The campaign types as dropdown options, with a blank first. */
export const CAMPAIGN_TYPE_OPTIONS = [
  { label: '--None--', value: '' },
  ...CAMPAIGN_TYPES.map(t => ({ label: t, value: t })),
];

interface MemberStatusSet {
  /** In the order a member moves through them. */
  statuses: string[];
  /** The statuses that count as a response. */
  responded: string[];
}

/** For a type with no set of its own, and for a campaign with no type. */
const DEFAULT_SET: MemberStatusSet = {
  statuses: ['Planned', 'Sent', 'Received', 'Opened', 'Clicked', 'Responded'],
  responded: ['Clicked', 'Responded'],
};

const EVENT_SET: MemberStatusSet = {
  statuses: ['Planned', 'Invited', 'Registered', 'Attended', 'No Show', 'Responded'],
  responded: ['Registered', 'Attended', 'Responded'],
};

const SETS: Record<string, MemberStatusSet> = {
  'email': {
    statuses: ['Planned', 'Sent', 'Opened', 'Clicked', 'Responded', 'Bounced', 'Unsubscribed'],
    responded: ['Clicked', 'Responded'],
  },
  'webinar': EVENT_SET,
  'event': EVENT_SET,
  'seminar / conference': EVENT_SET,
  'advertisement': {
    statuses: ['Planned', 'Sent', 'Clicked', 'Responded'],
    responded: ['Clicked', 'Responded'],
  },
  'banner ads': {
    statuses: ['Planned', 'Sent', 'Clicked', 'Responded'],
    responded: ['Clicked', 'Responded'],
  },
  'telemarketing': {
    statuses: ['Planned', 'Called', 'Reached', 'Not Interested', 'Responded'],
    responded: ['Reached', 'Responded'],
  },
};

function setFor(campaignType: string | null | undefined): MemberStatusSet {
  return SETS[(campaignType || '').trim().toLowerCase()] ?? DEFAULT_SET;
}

/** The member statuses of a campaign type; a member's own status is kept in the list if the type has no such status. */
export function memberStatusesFor(campaignType: string | null | undefined, current?: string | null): string[] {
  const statuses = setFor(campaignType).statuses;
  return current && !statuses.includes(current) ? [...statuses, current] : statuses;
}

/**
 * The status a new member starts with: Planned, the first step of every type. Being added to a
 * campaign records nothing sent yet; "Sent" (or "Invited") is set from the member's status when it
 * happens. A campaign under way used to start its members at its type's first step, so a contact
 * added to a running email campaign read "Sent" for an email nobody sent.
 */
export function initialMemberStatus(_campaignType?: string | null, _campaignStatus?: string | null): string {
  return 'Planned';
}

/** Whether a member with this status has responded to a campaign of this type. */
export function hasResponded(campaignType: string | null | undefined, status: string | null | undefined): boolean {
  const s = (status || '').trim().toLowerCase();
  return !!s && (setFor(campaignType).responded.some(r => r.toLowerCase() === s) || s === 'responded');
}

/** Campaign statuses that take no new members, as on the server (CampaignLinks.ClosedStatuses). */
export const CLOSED_CAMPAIGN_STATUSES = ['Aborted', 'Completed'];

/** Whether a campaign with this status takes new members: not one that ended or was called off. */
export function campaignAcceptsMembers(campaignStatus: string | null | undefined): boolean {
  const status = (campaignStatus || '').trim().toLowerCase();
  return !CLOSED_CAMPAIGN_STATUSES.some(s => s.toLowerCase() === status);
}

/** Why a closed campaign cannot take members, in the words the server uses. */
export function closedCampaignReason(campaignStatus: string | null | undefined): string {
  return `This campaign is ${(campaignStatus || '').trim() || 'closed'}, so it takes no new members.`;
}
