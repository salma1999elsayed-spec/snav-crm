import { scopeFilters } from './list-scope';

describe('list scope', () => {
  it('asks for the current user\'s own documents only under My, and for all otherwise', () => {
    expect(scopeFilters('mine', 'u-1')).toEqual({ CreatedBy: 'u-1' });
    expect(scopeFilters('all', 'u-1')).toEqual({});
    expect(scopeFilters('mine', '')).toEqual({});
  });
});
