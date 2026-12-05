import { ColumnLayout, ListColumn, listCellText, listSortOf } from './list-columns';

const COLUMNS: ListColumn[] = [
  { key: 'name', label: 'Name', locked: true, default: true },
  { key: 'email', label: 'Email', default: true },
  { key: 'phone', label: 'Phone', default: true },
  { key: 'city', label: 'City' },
  { key: 'labels', label: 'Labels', default: true },
];

describe('ColumnLayout', () => {
  let layout: ColumnLayout;
  const keys = () => layout.visible.map(c => c.key);

  beforeEach(() => layout = new ColumnLayout(COLUMNS));

  it('starts with the default columns, and keeps none while it shows them', () => {
    expect(keys()).toEqual(['name', 'email', 'phone', 'labels']);
    expect(layout.hidden.map(c => c.key)).toEqual(['city']);
    expect(layout.keys()).toEqual([]);
    expect(layout.isDefault()).toBeTrue();
  });

  it('shows the chosen columns in their order, skipping keys it no longer has and repeats', () => {
    layout.apply(['city', 'name', 'gone', 'city', 'email']);
    expect(keys()).toEqual(['city', 'name', 'email']);
    expect(layout.keys()).toEqual(['city', 'name', 'email']);
  });

  it('always shows a locked column, first when the choice left it out', () => {
    layout.apply(['phone', 'city']);
    expect(keys()).toEqual(['name', 'phone', 'city']);
    layout.toggle('name');
    expect(layout.has('name')).toBeTrue();
  });

  it('puts the defaults back for an empty or unusable choice', () => {
    layout.apply(['city']);
    layout.apply([]);
    expect(layout.isDefault()).toBeTrue();
    layout.apply(['gone']);
    expect(layout.isDefault()).toBeTrue();
    layout.apply(null);
    expect(layout.isDefault()).toBeTrue();
  });

  it('hides a column and shows it again at the end', () => {
    layout.toggle('email');
    expect(keys()).toEqual(['name', 'phone', 'labels']);
    layout.toggle('email');
    expect(keys()).toEqual(['name', 'phone', 'labels', 'email']);
  });

  it('shows every column when none is marked default', () => {
    const all = new ColumnLayout([{ key: 'a', label: 'A' }, { key: 'b', label: 'B' }]);
    expect(all.visible.map(c => c.key)).toEqual(['a', 'b']);
  });
});

describe('list cell and sort helpers', () => {
  it('shows a dash for nothing, and 0 as a value', () => {
    expect(listCellText(null)).toBe('—');
    expect(listCellText('  ')).toBe('—');
    expect(listCellText(0)).toBe('0');
    expect(listCellText({ text: 'Acme' })).toBe('Acme');
  });

  it('reads a sort as the server keeps it', () => {
    expect(listSortOf('name', 'desc')).toEqual({ field: 'name', direction: 'desc' });
    expect(listSortOf('name', null)).toEqual({ field: 'name', direction: 'asc' });
    expect(listSortOf('', 'desc')).toBeNull();
    expect(listSortOf(null, null)).toBeNull();
  });
});
