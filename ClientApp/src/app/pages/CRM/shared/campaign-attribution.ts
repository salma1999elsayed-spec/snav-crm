import { roundMoney } from './line-item-pricing';

/**
 * Campaign attribution and ROI: which Opportunities trace back to a Marketing Campaign
 * through its "Primary Campaign Source", and the revenue rolled up from them.
 *
 * PERSISTENCE: the CRM service keeps an opportunity's Primary Campaign Source
 * (Opportunity.PrimaryCampaignId) and a lead's (Lead.PrimaryCampaignId), and the pages read it
 * from the server; nothing of it is kept on the device. A lead's conversion carries the lead's
 * onto the opportunity it becomes (ConvLeadToOpport).
 */

export interface CampaignAttributed {
  primaryCampaignId?: string;
  stage?: string;
  amount?: number;
}

/** Whether an opportunity's Primary Campaign Source is the given campaign. */
export function matchesPrimaryCampaign(opp: CampaignAttributed, campaignId: string): boolean {
  return !!campaignId && opp.primaryCampaignId === campaignId;
}

export function opportunitiesForCampaign<T extends CampaignAttributed>(opportunities: T[], campaignId: string): T[] {
  return opportunities.filter(o => matchesPrimaryCampaign(o, campaignId));
}

export interface CampaignRevenueRollup {
  /** SUM(amount) over this campaign's Closed Won opportunities — the metric Objective 1 names. */
  totalRevenueGenerated: number;
  closedWonCount: number;
  /** Every opportunity attributed to this campaign, at any stage — the denominator for a win rate. */
  totalOpportunities: number;
  /** SUM(amount) over every opportunity attributed to this campaign, at any stage. */
  totalOpportunityValue: number;
}

/**
 * A campaign's ROI rollup: revenue is summed only over opportunities that are both linked to
 * this campaign (by Primary Campaign Source) and Closed Won — an open or lost deal has not
 * generated revenue yet, however it started.
 */
export function rollupCampaignRevenue<T extends CampaignAttributed>(opportunities: T[], campaignId: string): CampaignRevenueRollup {
  const attributed = opportunitiesForCampaign(opportunities, campaignId);
  const won = attributed.filter(o => o.stage === 'Closed Won');
  return {
    totalRevenueGenerated: roundMoney(won.reduce((sum, o) => sum + (Number(o.amount) || 0), 0)),
    closedWonCount: won.length,
    totalOpportunities: attributed.length,
    totalOpportunityValue: roundMoney(attributed.reduce((sum, o) => sum + (Number(o.amount) || 0), 0)),
  };
}

/** What the performance of a campaign is read from. */
export interface CampaignLike {
  id: string;
  type?: string;
  parentCampaignId?: string | null;
  budgetedCost?: number | null;
  actualCost?: number | null;
}
export interface CampaignMemberLike {
  campaignId: string;
  memberType: 'Lead' | 'Contact' | string;
  status: string;
}

/** A campaign's results, or a campaign and its sub-campaigns' together. */
export interface CampaignPerformance {
  totalMembers: number;
  leads: number;
  contacts: number;
  /** Members whose status counts as a response for their campaign's type. */
  responses: number;
  /** Responses as a % of members; 0 without members. */
  responseRate: number;
  opportunities: number;
  opportunityValue: number;
  wonCount: number;
  wonValue: number;
  budgetedCost: number;
  actualCost: number;
  /** (Won value − Actual cost) ÷ Actual cost, as a %; null while there is no actual cost. */
  roi: number | null;
}

/**
 * The campaign and every campaign under it, at any depth, the campaign first. A loop in the
 * parents (which the server refuses, but older data may hold) is walked once.
 */
export function campaignAndDescendants<T extends CampaignLike>(campaigns: T[], rootId: string): T[] {
  const root = campaigns.find(c => c.id === rootId);
  if (!root) { return []; }
  const found: T[] = [root];
  const seen = new Set([rootId]);
  for (let i = 0; i < found.length; i++) {
    for (const child of campaigns.filter(c => c.parentCampaignId === found[i].id && !seen.has(c.id))) {
      seen.add(child.id);
      found.push(child);
    }
  }
  return found;
}

/** The results of the given campaigns together: their members, responses, opportunities, costs and ROI. */
export function campaignPerformance(
  campaigns: CampaignLike[],
  members: CampaignMemberLike[],
  opportunities: CampaignAttributed[],
  responded: (campaignType: string | undefined, status: string) => boolean,
): CampaignPerformance {
  const byId = new Map(campaigns.map(c => [c.id, c]));
  const own = members.filter(m => byId.has(m.campaignId));
  const responses = own.filter(m => responded(byId.get(m.campaignId)?.type, m.status)).length;
  const rollups = campaigns.map(c => rollupCampaignRevenue(opportunities, c.id));
  const sum = (values: number[]) => roundMoney(values.reduce((s, v) => s + (Number(v) || 0), 0));
  const wonValue = sum(rollups.map(r => r.totalRevenueGenerated));
  const actualCost = sum(campaigns.map(c => c.actualCost ?? 0));
  return {
    totalMembers: own.length,
    leads: own.filter(m => m.memberType === 'Lead').length,
    contacts: own.filter(m => m.memberType === 'Contact').length,
    responses,
    responseRate: own.length ? Math.round((responses / own.length) * 1000) / 10 : 0,
    opportunities: rollups.reduce((s, r) => s + r.totalOpportunities, 0),
    opportunityValue: sum(rollups.map(r => r.totalOpportunityValue)),
    wonCount: rollups.reduce((s, r) => s + r.closedWonCount, 0),
    wonValue,
    budgetedCost: sum(campaigns.map(c => c.budgetedCost ?? 0)),
    actualCost,
    roi: actualCost > 0 ? Math.round(((wonValue - actualCost) / actualCost) * 1000) / 10 : null,
  };
}
