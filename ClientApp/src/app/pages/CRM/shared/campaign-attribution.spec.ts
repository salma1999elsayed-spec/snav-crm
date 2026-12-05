import { matchesPrimaryCampaign, opportunitiesForCampaign, rollupCampaignRevenue } from './campaign-attribution';

describe('campaign-attribution', () => {
  describe('matchesPrimaryCampaign', () => {
    it('matches only an opportunity whose Primary Campaign Source is this campaign', () => {
      expect(matchesPrimaryCampaign({ primaryCampaignId: 'camp-1' }, 'camp-1')).toBeTrue();
      expect(matchesPrimaryCampaign({ primaryCampaignId: 'camp-2' }, 'camp-1')).toBeFalse();
      expect(matchesPrimaryCampaign({}, 'camp-1')).toBeFalse();
    });

    it('matches nothing when no campaign is asked for', () => {
      expect(matchesPrimaryCampaign({ primaryCampaignId: 'camp-1' }, '')).toBeFalse();
    });
  });

  it('filters a list down to one campaign’s opportunities, regardless of stage', () => {
    const opportunities = [
      { id: 'a', primaryCampaignId: 'camp-1', stage: 'Closed Won', amount: 100 },
      { id: 'b', primaryCampaignId: 'camp-1', stage: 'Qualify', amount: 50 },
      { id: 'c', primaryCampaignId: 'camp-2', stage: 'Closed Won', amount: 999 },
      { id: 'd', stage: 'Closed Won', amount: 999 },
    ];
    expect(opportunitiesForCampaign(opportunities, 'camp-1').map(o => o.id)).toEqual(['a', 'b']);
  });

  describe('rollupCampaignRevenue', () => {
    it('sums amount over only this campaign’s Closed Won opportunities', () => {
      const opportunities = [
        { primaryCampaignId: 'camp-1', stage: 'Closed Won', amount: 50000 },
        { primaryCampaignId: 'camp-1', stage: 'Closed Won', amount: 12000 },
        { primaryCampaignId: 'camp-1', stage: 'Negotiate', amount: 80000 }, // open — not counted
        { primaryCampaignId: 'camp-1', stage: 'Closed Lost', amount: 30000 }, // lost — not counted
        { primaryCampaignId: 'camp-2', stage: 'Closed Won', amount: 999999 }, // different campaign
        { stage: 'Closed Won', amount: 500 }, // no campaign at all
      ];

      expect(rollupCampaignRevenue(opportunities, 'camp-1')).toEqual({
        totalRevenueGenerated: 62000, closedWonCount: 2, totalOpportunities: 4, totalOpportunityValue: 172000,
      });
    });

    it('rolls up to zero revenue for a campaign with no Closed Won opportunities', () => {
      const opportunities = [
        { primaryCampaignId: 'camp-1', stage: 'Qualify', amount: 50000 },
        { primaryCampaignId: 'camp-1', stage: 'Closed Lost', amount: 12000 },
      ];
      expect(rollupCampaignRevenue(opportunities, 'camp-1')).toEqual({
        totalRevenueGenerated: 0, closedWonCount: 0, totalOpportunities: 2, totalOpportunityValue: 62000,
      });
    });

    it('rolls up an unknown or empty campaign id to all zeros', () => {
      const opportunities = [{ primaryCampaignId: 'camp-1', stage: 'Closed Won', amount: 50000 }];
      expect(rollupCampaignRevenue(opportunities, 'camp-nonexistent'))
        .toEqual({ totalRevenueGenerated: 0, closedWonCount: 0, totalOpportunities: 0, totalOpportunityValue: 0 });
      expect(rollupCampaignRevenue(opportunities, ''))
        .toEqual({ totalRevenueGenerated: 0, closedWonCount: 0, totalOpportunities: 0, totalOpportunityValue: 0 });
      expect(rollupCampaignRevenue([], 'camp-1'))
        .toEqual({ totalRevenueGenerated: 0, closedWonCount: 0, totalOpportunities: 0, totalOpportunityValue: 0 });
    });

    it('treats a missing amount as zero and rounds the total to the cent', () => {
      const opportunities = [
        { primaryCampaignId: 'camp-1', stage: 'Closed Won', amount: undefined as any },
        { primaryCampaignId: 'camp-1', stage: 'Closed Won', amount: 10.1 },
        { primaryCampaignId: 'camp-1', stage: 'Closed Won', amount: 10.2 },
      ];
      expect(rollupCampaignRevenue(opportunities, 'camp-1').totalRevenueGenerated).toBe(20.3);
    });
  });
});
