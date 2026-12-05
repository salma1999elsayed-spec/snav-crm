import { CommonModule } from '@angular/common';
import { Component, Input } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { ButtonModule } from 'primeng/button';
import { DropdownModule } from 'primeng/dropdown';
import { TooltipModule } from 'primeng/tooltip';

import { ListPaging } from './list-paging';

/**
 * The footer under a CRM list: rows-per-page, the range being shown, and the page arrows.
 *
 * Same markup Leads, Contacts and Accounts each carried their own copy of. A component rather
 * than a fourth copy, so the eight screens that had no footer at all get the one that is
 * already familiar instead of eight slightly different ones.
 *
 * `serverTotal` is optional and only for screens that fetch a capped page (`rows: 1000`). When
 * the server holds more than the screen loaded, the footer says so — otherwise the pager reads
 * as though these were all the records there are, which is how the cap went unnoticed.
 */
@Component({
  selector: 'crm-list-paginator',
  standalone: true,
  imports: [CommonModule, FormsModule, ButtonModule, DropdownModule, TooltipModule],
  template: `
    <div class="d-flex justify-content-between align-items-center px-3 py-2 border-top bg-white"
         *ngIf="paging && paging.total > 0">
      <div class="d-flex align-items-center gap-2 small text-muted">
        <span>Rows per page:</span>
        <p-dropdown [options]="paging.pageSizeOptions" [(ngModel)]="paging.pageSize"
                    optionLabel="label" optionValue="value"
                    (onChange)="paging.onPageSizeChange()"
                    styleClass="p-inputtext-sm" [style]="{ width: '80px' }"></p-dropdown>
      </div>

      <div class="small text-muted">
        Showing {{ paging.firstRow }}–{{ paging.lastRow }} of {{ paging.total }}
        <span *ngIf="isTruncated" class="text-warning ms-2"
              [pTooltip]="'The server holds ' + serverTotal + ' records and this screen loaded the first ' + paging.total + '. Search and filters only see the loaded ones.'">
          <i class="pi pi-exclamation-triangle"></i>
          first {{ paging.total }} of {{ serverTotal }}
        </span>
      </div>

      <div class="d-flex align-items-center gap-1">
        <button pButton icon="pi pi-angle-double-left" class="p-button-text p-button-sm"
                pTooltip="First page" [disabled]="paging.isFirstPage"
                (click)="paging.goToPage(1)"></button>
        <button pButton icon="pi pi-angle-left" class="p-button-text p-button-sm"
                pTooltip="Previous page" [disabled]="paging.isFirstPage"
                (click)="paging.goToPage(paging.currentPage - 1)"></button>
        <span class="small px-2">Page {{ paging.currentPage }} of {{ paging.totalPages }}</span>
        <button pButton icon="pi pi-angle-right" class="p-button-text p-button-sm"
                pTooltip="Next page" [disabled]="paging.isLastPage"
                (click)="paging.goToPage(paging.currentPage + 1)"></button>
        <button pButton icon="pi pi-angle-double-right" class="p-button-text p-button-sm"
                pTooltip="Last page" [disabled]="paging.isLastPage"
                (click)="paging.goToPage(paging.totalPages)"></button>
      </div>
    </div>
  `,
})
export class CrmListPaginatorComponent {
  @Input({ required: true }) paging!: ListPaging<unknown>;

  /** What the server reported it holds. Leave unset on screens that load everything. */
  @Input() serverTotal: number | null = null;

  get isTruncated(): boolean {
    return this.serverTotal !== null && this.serverTotal > this.paging.total;
  }
}
