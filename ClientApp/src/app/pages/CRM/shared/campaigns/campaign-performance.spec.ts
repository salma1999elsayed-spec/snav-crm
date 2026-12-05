import { hasResponded, initialMemberStatus, memberStatusesFor } from './campaign-member-status';
import { campaignAndDescendants, campaignPerformance } from '../campaign-attribution';

describe('campaign member statuses', () => {
  it('follow the campaign type', () => {
    expect(memberStatusesFor('Email')).toEqual(['Planned', 'Sent', 'Opened', 'Clicked', 'Responded', 'Bounced', 'Unsubscribed']);
    expect(memberStatusesFor('Webinar')).toContain('Attended');
    // A new member starts Planned whatever the type: being added sends nothing.
    expect(initialMemberStatus('Webinar', 'In Progress')).toBe('Planned');
    expect(initialMemberStatus('', 'In Progress')).toBe('Planned');
  });

  it("keep a member's own status in the list when its type has no such status", () => {
    expect(memberStatusesFor('Email', 'Attended')).toContain('Attended');
  });

  it('count a response by the type: an attended webinar, a clicked email, any Responded', () => {
    expect(hasResponded('Webinar', 'Attended')).toBeTrue();
    expect(hasResponded('Webinar', 'Invited')).toBeFalse();
    expect(hasResponded('Email', 'Clicked')).toBeTrue();
    expect(hasResponded('Email', 'Opened')).toBeFalse();
    expect(hasResponded('Telemarketing', 'responded')).toBeTrue();
  });
});

describe('campaign performance', () => {
  const campaigns = [
    { id: 'root', type: 'Email', budgetedCost: 1000, actualCost: 800 },
    { id: 'child', type: 'Webinar', parentCampaignId: 'root', budgetedCost: 500, actualCost: 200 },
    { id: 'grandchild', type: 'Event', parentCampaignId: 'child', actualCost: 0 },
    { id: 'other', type: 'Email', actualCost: 50 },
  ];
  const members = [
    { campaignId: 'root', memberType: 'Lead', status: 'Clicked' },
    { campaignId: 'root', memberType: 'Contact', status: 'Sent' },
    { campaignId: 'child', memberType: 'Contact', status: 'Attended' },
    { campaignId: 'other', memberType: 'Lead', status: 'Responded' },
  ];
  const opportunities = [
    { primaryCampaignId: 'root', stage: 'Closed Won', amount: 3000 },
    { primaryCampaignId: 'root', stage: 'Propose', amount: 2000 },
    { primaryCampaignId: 'child', stage: 'Closed Won', amount: 1000 },
    { primaryCampaignId: 'other', stage: 'Closed Won', amount: 9999 },
  ];

  it("reads members, responses, opportunities, the value won and ROI for one campaign", () => {
    const p = campaignPerformance([campaigns[0]], members, opportunities, hasResponded);
    expect(p).toEqual(jasmine.objectContaining({
      totalMembers: 2, leads: 1, contacts: 1, responses: 1, responseRate: 50,
      opportunities: 2, opportunityValue: 5000, wonCount: 1, wonValue: 3000,
      budgetedCost: 1000, actualCost: 800, roi: 275,
    }));
  });

  it('has no ROI while there is no actual cost', () => {
    expect(campaignPerformance([campaigns[2]], members, opportunities, hasResponded).roi).toBeNull();
  });

  it('rolls a campaign and every sub-campaign up together, and nothing else', () => {
    const tree = campaignAndDescendants(campaigns, 'root');
    expect(tree.map(c => c.id)).toEqual(['root', 'child', 'grandchild']);
    const p = campaignPerformance(tree, members, opportunities, hasResponded);
    expect(p).toEqual(jasmine.objectContaining({
      totalMembers: 3, responses: 2, wonValue: 4000, budgetedCost: 1500, actualCost: 1000, roi: 300,
    }));
  });

  it('walks a loop in the parents once', () => {
    const looped = [{ id: 'a', parentCampaignId: 'b' }, { id: 'b', parentCampaignId: 'a' }];
    expect(campaignAndDescendants(looped, 'a').map(c => c.id)).toEqual(['a', 'b']);
  });
});
