import { LazyLoadEvent } from 'primeng/api';
import { Component, EventEmitter, Input, NgModule, OnInit, Output } from '@angular/core';
import { FormsModule } from '@angular/forms';

import { ICustomGridService } from './ICustom-grid-service';
import { ColumnConfiguration } from './custom-grid-models/ColumnConfiguration';
import { cellOperations } from './custom-grid-models/CellOperations';
import { GridInformation } from './custom-grid-models/GridInformation';
import { TranslateModule } from '@ngx-translate/core';

 import { ButtonModule } from 'primeng/button';
import { TableModule } from 'primeng/table';
import { InputTextModule } from 'primeng/inputtext';
import { CommonModule } from '@angular/common';
@Component({
  selector: 'app-custom-grid2',
  templateUrl: './custom-grid.component.html',
  styleUrls: ['./custom-grid.component.css']
})
export class CustomGridComponent implements OnInit {
  @Input() columnConfiguration: ColumnConfiguration|any;
  @Input() gridInfo: GridInformation = {}
  @Input() dataService?: ICustomGridService;
  @Output() onEventChange: EventEmitter<any> = new EventEmitter();
  
  totalRecords: number = 0;
  first = 0;
  rows = 10;
  filters: { [key: string]: any } = {};
  exportColumns?: any[];
  globalFilterValue: string | any;
  searchText: string = "";
  filteredData: any[]=[]


 
  constructor() {





  }
  getNestedValue(item: any, field: string): any {
    return field.split('.').reduce((acc, part) => acc && acc[part], item);
  }

  onActionClick(operationType?: cellOperations, item?: any) {

    this.onEventChange?.emit({ operationType: operationType, item: item })
  }
  ngOnInit() {
 

  }



  loadData(event: LazyLoadEvent|any) {
    this.first = event.first || 0;
    this.rows = event.rows || 10;
    this.filters = event.filters || {};
    event.first = event.first || 0;
    event.rows = event.rows || 10;
    event.filters = event.filters || {};
    const original=event
    const transformed = {
      pageIndex: original.first / original.rows + 1, // Convert to 1-based index
      pageSize: original.rows,
      orders: original.sortField ? { [original.sortField]: original.sortOrder === -1 ? 0 : 1 } : {},
      filters: original.filters,
      search: original.globalFilter ?? ""
    };
    this.dataService?.LoadDate(transformed).subscribe(res => {
      this.filteredData = res.Data;
      this.totalRecords = res.TotalCount
    });

  }

  onSearch() {

      this.loadData({ first: 0, globalFilter: this.searchText });


  }

  onFilter(filter:any) {

    this.loadData({ first: 0, filters: filter });


}


  // Row edits from the page after a save or delete, without reloading the page of rows. Each one gives the table a
  // new array (so it re-renders whatever its change detection) and keeps the paginator's total in step.

  /** A row the page just created: shown first. */
  addnewItem(item: any) {
    this.filteredData = [item, ...this.filteredData];
    this.totalRecords++;
  }

  /** A row the page just saved: merged into the row with this id; nothing happens when it is not on this page. */
  updateItem(item: any, id: any) {
    const index = this.filteredData.findIndex((dataItem: any) => dataItem.id === id);
    if (index !== -1) {
      this.filteredData = this.filteredData.map((dataItem: any, i: number) => i === index ? { ...dataItem, ...item } : dataItem);
    }
  }

  /** A row the page just deleted (matched by id): removed, and the total goes down by what was removed. */
  deleteItem(item: any) {
    const before = this.filteredData.length;
    this.filteredData = this.filteredData.filter((dataItem: any) => dataItem.id !== item?.id);
    this.totalRecords = Math.max(0, this.totalRecords - (before - this.filteredData.length));
}






  // confirmDelete(item:any) {
  //   this.confirmationService.confirm({
  //       message: 'Are you sure that you want to proceed?',
  //       header: 'Confirmation',
  //       icon: 'pi pi-exclamation-triangle',
  //       accept: () => {
  //            this.messageService.add({ severity: 'info', summary: 'Confirmed', detail: 'You have accepted' });
  //       },
  //       reject: (type:any) => {
  //           switch (type) {
  //               case ConfirmEventType.REJECT:
  //                   this.messageService.add({ severity: 'error', summary: 'Rejected', detail: 'You have rejected' });
  //                   break;
  //               case ConfirmEventType.CANCEL:
  //                   this.messageService.add({ severity: 'warn', summary: 'Cancelled', detail: 'You have cancelled' });
  //                   break;
  //           }
  //       }
  //   });
  // }

  translateKey(key: string) {
    console.log("cccccc",this.gridInfo.translatePath + key);
    return (this.gridInfo.translatePath + key);
  }


  exportToCSV(){

  }
  exportExcel(){

  }
  exportPdf(){

  }
  copy(){

  }
}

@NgModule({
  imports: [
    ButtonModule,
    TableModule,
    FormsModule,
    CommonModule,
    InputTextModule,
    TranslateModule,
    
  ],
  declarations: [CustomGridComponent],
  exports: [CustomGridComponent]
})
export class CustomGridModule2 { }
 