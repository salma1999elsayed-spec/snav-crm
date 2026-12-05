import { CrmCase, caseFromServer } from '../../cases/case-api.service';
import { caseDetailLink } from '../../cases/case-routes';
import { caseListView, isMyCase } from './case-list-views';

const ME = { id: 'u-1', name: 'Mazen' };

function kase(over: Partial<CrmCase>): CrmCase {
  return { ...caseFromServer({ id: 'c', subject: 'Printer', status: 'New', priority: 'Medium', ownerId: 'u-1' }), ...over };
}

describe('case list views', () => {
  const cases = [
    kase({ id: '1', status: 'New' }),
    kase({ id: '2', status: 'Working', ownerId: 'u-2' }),
    kase({ id: '3', status: 'Escalated', ownerId: 'U-1' }),
    kase({ id: '4', status: 'Closed' }),
    kase({ id: '5', status: 'New', ownerId: '' }),
  ];
  const ids = (view: string) => cases.filter(c => caseListView(view).includes(c, ME)).map(c => c.id);

  it('All Open Cases leaves out closed ones', () => {
    expect(ids('All Open Cases')).toEqual(['1', '2', '3', '5']);
  });

  it('filters by status', () => {
    expect(ids('New Cases')).toEqual(['1', '5']);
    expect(ids('Working Cases')).toEqual(['2']);
    expect(ids('Escalated Cases')).toEqual(['3']);
    expect(ids('Closed Cases')).toEqual(['4']);
  });

  it('My Cases are owned by the signed-in user\'s id', () => {
    expect(ids('My Cases')).toEqual(['1', '3', '4']);
    expect(ids('My Open Cases')).toEqual(['1', '3']);
    expect(isMyCase(kase({ ownerId: '' }), ME)).toBeFalse();
  });

  it('Unassigned Cases are owned by no one', () => {
    expect(ids('Unassigned Cases')).toEqual(['5']);
  });

  it('an unknown view falls back to All Open Cases', () => {
    expect(caseListView('Recently Viewed').name).toBe('All Open Cases');
  });
});

describe('case links', () => {
  it('opens a case under the Service page', () => {
    expect(caseDetailLink('c1')).toEqual(['/crm/leads/service/cases', 'c1']);
  });
});
