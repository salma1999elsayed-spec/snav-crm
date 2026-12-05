import { ListPaging } from './list-paging';

describe('ListPaging', () => {
  const rows = (n: number) => Array.from({ length: n }, (_, i) => ({ id: i }));

  let source: { id: number }[];
  let paging: ListPaging<{ id: number }>;

  beforeEach(() => {
    source = rows(30);
    paging = new ListPaging(() => source);
    paging.pageSize = 25;
  });

  it('draws one page, not the whole array', () => {
    expect(paging.items.length).toBe(25);
    expect(paging.items[0].id).toBe(0);
  });

  it('draws the remainder on the last page', () => {
    paging.goToPage(2);
    expect(paging.items.length).toBe(5);
    expect(paging.items[0].id).toBe(25);
  });

  it('reports the range it is showing', () => {
    expect(paging.firstRow).toBe(1);
    expect(paging.lastRow).toBe(25);

    paging.goToPage(2);
    expect(paging.firstRow).toBe(26);
    expect(paging.lastRow).toBe(30);
  });

  it('refuses a page outside the range', () => {
    paging.goToPage(0);
    expect(paging.currentPage).toBe(1);
    paging.goToPage(3);
    expect(paging.currentPage).toBe(1);
  });

  it('follows the array it was given, so filtering repages on its own', () => {
    source.length = 0;
    source.push(...rows(4));

    expect(paging.total).toBe(4);
    expect(paging.totalPages).toBe(1);
    expect(paging.items.length).toBe(4);
  });

  /**
   * A screen that filters its own array need not call reset(), and filtering down can leave
   * currentPage past the end. Showing the last real page beats showing an empty table.
   */
  it('shows the last real page when filtering strands it past the end', () => {
    paging.goToPage(2);
    source.length = 0;
    source.push(...rows(3));

    expect(paging.items.length).toBe(3);
    expect(paging.firstRow).toBe(1);
    expect(paging.lastRow).toBe(3);
    expect(paging.isLastPage).toBeTrue();
  });

  it('reads as one empty page rather than "Page 1 of 0"', () => {
    source.length = 0;

    expect(paging.totalPages).toBe(1);
    expect(paging.items).toEqual([]);
    expect(paging.firstRow).toBe(0);
    expect(paging.lastRow).toBe(0);
    expect(paging.isFirstPage).toBeTrue();
    expect(paging.isLastPage).toBeTrue();
  });

  it('goes back to the first page when the page size changes, since every page renumbers', () => {
    paging.goToPage(2);
    paging.pageSize = 10;
    paging.onPageSizeChange();

    expect(paging.currentPage).toBe(1);
    expect(paging.totalPages).toBe(3);
    expect(paging.items.length).toBe(10);
  });

  it('disables the arrows at each end', () => {
    expect(paging.isFirstPage).toBeTrue();
    expect(paging.isLastPage).toBeFalse();

    paging.goToPage(2);
    expect(paging.isFirstPage).toBeFalse();
    expect(paging.isLastPage).toBeTrue();
  });
});
