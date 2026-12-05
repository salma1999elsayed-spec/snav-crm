/**
 * Paging for a CRM list that already holds its rows.
 *
 * Every CRM list screen fetches its records in one request (`rows: 1000`) because the search,
 * the filter panels and the duplicate checks all read the loaded array as the complete set.
 * That is fine, but it means the screen has to page the array itself — and only Leads, Contacts
 * and Accounts did. The rest drew every row in one column, so a tenant with a few hundred
 * records got a page that scrolls forever and a browser that struggles to paint it.
 *
 * Rather than a fourth, fifth and sixth hand-written copy of the same four expressions, each
 * screen keeps one of these and reads `items` where it used to read its filtered array.
 *
 * It holds no data. `rows` is a callback onto whatever array the screen already filters, so
 * paging follows the filters without the screen having to keep the two in step.
 *
 * Pair it with <crm-list-paginator [paging]="paging"> for the footer.
 */

/** Rows per page on every CRM table (Leads, Contacts, Accounts, Opportunities, Contracts, Cases). */
export const CRM_PAGE_SIZE_OPTIONS: { label: string; value: number }[] = [
  { label: '10', value: 10 },
  { label: '25', value: 25 },
  { label: '50', value: 50 },
];

export class ListPaging<T> {
  /** 1-based, as the footer shows it. */
  currentPage = 1;

  pageSize = 25;

  /**
   * Matches the options Leads/Contacts/Accounts already offer, in p-dropdown's shape. The array
   * type is mutable because p-dropdown's [options] input is typed `any[]` and rejects a
   * ReadonlyArray; `readonly` on the field still stops it being swapped out.
   */
  readonly pageSizeOptions: { label: string; value: number }[] = CRM_PAGE_SIZE_OPTIONS;

  constructor(private readonly rows: () => readonly T[]) {}

  /** How many rows there are to page over — after the screen's filters, not the server's total. */
  get total(): number {
    return this.rows().length;
  }

  /**
   * At least 1, so an empty list reads "Page 1 of 1" rather than "Page 1 of 0" and both arrows
   * stay disabled.
   */
  get totalPages(): number {
    return Math.max(1, Math.ceil(this.total / this.pageSize));
  }

  /** The rows to draw: the current page of them. */
  get items(): T[] {
    const start = (this.clampedPage - 1) * this.pageSize;
    return this.rows().slice(start, start + this.pageSize) as T[];
  }

  /** First row number shown, 1-based; 0 when there is nothing to show. */
  get firstRow(): number {
    return this.total ? (this.clampedPage - 1) * this.pageSize + 1 : 0;
  }

  /** Last row number shown — the page end, or the final row when the last page is short. */
  get lastRow(): number {
    return Math.min(this.clampedPage * this.pageSize, this.total);
  }

  get isFirstPage(): boolean {
    return this.clampedPage <= 1;
  }

  get isLastPage(): boolean {
    return this.clampedPage >= this.totalPages;
  }

  goToPage(page: number): void {
    if (page < 1 || page > this.totalPages) { return; }
    this.currentPage = page;
  }

  /** A different page size renumbers every page, so go back to the first one. */
  onPageSizeChange(): void {
    this.currentPage = 1;
  }

  /** Call after filtering or reloading, so the view does not sit on a page that no longer exists. */
  reset(): void {
    this.currentPage = 1;
  }

  /**
   * Filtering down to fewer rows can leave currentPage past the end — the screen filters its own
   * array and may not call reset(). Reading through this keeps the view on the last real page
   * instead of showing nothing, without writing to currentPage from a getter.
   */
  private get clampedPage(): number {
    return Math.min(Math.max(1, this.currentPage), this.totalPages);
  }
}
