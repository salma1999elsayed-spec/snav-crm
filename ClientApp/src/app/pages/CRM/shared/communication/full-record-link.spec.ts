import { fullRecordLink } from './crm-activity-timeline.component';

describe('fullRecordLink', () => {
  const ID = 'aaaaaaaa-bbbb-4ccc-8ddd-eeeeeeeeeeee';

  it('opens a task or a call on the task page and a meeting on the activity page, from every record page', () => {
    expect(fullRecordLink('task', ID)).toEqual(['/crm/activities', 'tasks', ID]);
    expect(fullRecordLink('call', ID)).toEqual(['/crm/activities', 'tasks', ID]);
    expect(fullRecordLink('meeting', ID)).toEqual(['/crm/activities', 'detail', ID]);
  });

  it('has nothing to open for an email, or for an activity without a server id', () => {
    expect(fullRecordLink('email', ID)).toBeNull();
    expect(fullRecordLink('call', 'act-1760000000000')).toBeNull();
    expect(fullRecordLink('task', undefined)).toBeNull();
  });
});
