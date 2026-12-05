import { initialMemberStatus } from './campaign-member-status';

describe('initialMemberStatus', () => {
  it('starts the members of a planned campaign as Planned: nothing was sent', () => {
    expect(initialMemberStatus('Email', 'Planned')).toBe('Planned');
    expect(initialMemberStatus('Webinar', 'Planned')).toBe('Planned');
    expect(initialMemberStatus('Email', '')).toBe('Planned');
    expect(initialMemberStatus(null, undefined)).toBe('Planned');
  });

  it('starts the members of a campaign under way as Planned too: adding them sent nothing', () => {
    expect(initialMemberStatus('Email', 'In Progress')).toBe('Planned');
    expect(initialMemberStatus('Webinar', 'In Progress')).toBe('Planned');
    expect(initialMemberStatus('Telemarketing', 'Completed')).toBe('Planned');
  });
});
