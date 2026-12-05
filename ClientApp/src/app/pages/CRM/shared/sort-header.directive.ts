import { Directive, HostBinding, HostListener, Input } from '@angular/core';
import { ServerPaging } from './server-paging';

/**
 * A column header that sorts its list on the server: `<th crmSort="Subject" [sortPaging]="paging">`. A click sorts
 * ascending, then descending, then back to the list's own order; the arrow shows which (styles.scss, .crm-sort).
 */
@Directive({
  selector: 'th[crmSort]',
  standalone: true,
})
export class SortHeaderDirective {
  /** The server's field name for this column. */
  @Input('crmSort') field = '';
  @Input() sortPaging?: ServerPaging<any>;

  @HostBinding('class.crm-sort') readonly sortable = true;

  @HostBinding('class.crm-sort-asc') get asc(): boolean {
    return this.sortPaging?.sort?.field === this.field && this.sortPaging.sort.dir === 'asc';
  }

  @HostBinding('class.crm-sort-desc') get desc(): boolean {
    return this.sortPaging?.sort?.field === this.field && this.sortPaging.sort.dir === 'desc';
  }

  @HostBinding('attr.aria-sort') get ariaSort(): string {
    return this.asc ? 'ascending' : this.desc ? 'descending' : 'none';
  }

  @HostListener('click') toggle(): void {
    if (this.field) { this.sortPaging?.setSort(this.field); }
  }
}
