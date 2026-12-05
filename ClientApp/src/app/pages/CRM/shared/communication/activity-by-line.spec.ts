import { userFromDirectory } from '../crm-users.service';
import { rememberUserNames } from '../user-display.util';
import { activityByLine } from './activity-by-line';

describe('who an activity is assigned to', () => {
  const MONA = 'b1a5e0c3-0001-4c0a-9a11-0000000000a1';
  const OMAR = 'b1a5e0c3-0002-4c0a-9a11-0000000000a2';

  it('names the assignee of a task, a call or an event, else its creator, when the card is shown', () => {
    const call = { type: 'call', assignedToId: MONA, createdById: OMAR };
    // Read before the users came in: no name yet, the id's short form.
    expect(activityByLine(call).byName).toContain('User');
    rememberUserNames([{ id: MONA, name: 'Mona Adel' }, { id: OMAR, name: 'Omar Said' }]);
    expect(activityByLine(call)).toEqual({ byLabel: 'Assigned to', byName: 'Mona Adel' });
    expect(activityByLine({ type: 'meeting', createdById: OMAR })).toEqual({ byLabel: 'Assigned to', byName: 'Omar Said' });
    expect(activityByLine({ type: 'task', assignedToId: OMAR })).toEqual({ byLabel: 'Assigned to', byName: 'Omar Said' });
    expect(activityByLine({ type: 'email', loggedBy: 'Mona Adel' })).toEqual({ byLabel: 'Sent by', byName: 'Mona Adel' });
  });

  it('offers only the workspace users who can still sign in', () => {
    expect(userFromDirectory({ id: MONA, name: 'Mona Adel', email: 'mona@example.com', isActive: true })).toEqual({ id: MONA, name: 'Mona Adel', email: 'mona@example.com' });
    expect(userFromDirectory({ id: MONA, name: 'Mona Adel', isActive: false })).toBeNull();
    expect(userFromDirectory({ id: '', name: 'No Account' })).toBeNull();
    expect(userFromDirectory({ id: OMAR, name: ' ', email: 'omar@example.com' })?.name).toBe('omar@example.com');
  });
});
