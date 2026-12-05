import { Component, OnInit, ViewChild, inject } from '@angular/core';
import { ConfirmationService, MessageService, ConfirmEventType } from 'primeng/api';
import { cellOperations } from '../../../shared/custom-grid/custom-grid-models/CellOperations';
import { ColumnConfiguration } from '../../../shared/custom-grid/custom-grid-models/ColumnConfiguration';
import { GridInformation } from '../../../shared/custom-grid/custom-grid-models/GridInformation';
import { CustomGridComponent } from '../../../shared/custom-grid/custom-grid.component';
import { InboxService } from 'src/app/pages/CRM/inbox/inbox.service';
import { Router } from '@angular/router';
import { forkJoin, of } from 'rxjs';
import { catchError, map } from 'rxjs/operators';
import { CrmPageApi } from 'src/app/pages/CRM/shared/server-paging';
import { parseServerTimestamp } from 'src/app/pages/CRM/crm-payload.util';
import { extractApiErrorMessage } from 'src/app/pages/CRM/accounts/accounts.service';

export interface DueItem {
  id: string;
  title: string;
  sourceType: 'Meeting' | 'Activity';
  status: string;
  dueDate: Date | null;
  overdue: boolean;
}

@Component({
  selector: 'app-inbox',
  templateUrl: './inbox.component.html',
  styleUrls: ['./inbox.component.css']
})
export class InboxComponent implements OnInit {

  columns?: ColumnConfiguration;
  operationType = cellOperations;
  info?: GridInformation;
  operation= cellOperations
    @ViewChild('customGrid') customGrid!: CustomGridComponent;

  dueItems: DueItem[] = [];
  loadingDueItems = true;

  assignableUsers: { label: string; value: string }[] = [];
  displayAssignDialog = false;
  itemToAssign: any = null;
  selectedAssignee: string | null = null;

  // Items whose due date falls inside this window (overdue or due soon) are shown.
  private readonly DUE_SOON_WINDOW_DAYS = 14;
  /** The most due items read of each kind. */
  private readonly DUE_ITEMS_READ = 100;
  private readonly pageApi = inject(CrmPageApi);

  constructor(public dataService: InboxService,
private confirmationService:ConfirmationService,
private messageService:MessageService,
private router: Router,
) {

}
  ngOnInit() {
  
    this.columns = {
      columns: [
        // { header: "ID", field: "id" },
        { header: "Subject", field: "subject" },
        { header: "Is Finished", field: "isFinished" },
        { header: "Priority", field: "priority" },
        { header: "Is Accepted", field: "isAccepted" },
      ],

      hasAction: true,
      cellRendererParams: [
        { cellOperations: this.operationType.otherOperation, icon: "pi pi-check", label: "Accept" },
        { cellOperations: this.operationType.otherOperation2, icon: "pi pi-user-edit", label: "Assign" },
        { cellOperations: this.operationType.otherOperation3, icon: "pi pi-flag-fill", label: "Finish" },
        { cellOperations: this.operationType.delete, icon: "pi pi-trash" },
      ],
      headerRendererParams: [
      //  { cellOperations: this.operationType.add, icon: "pi pi-plus",label:"Add New" },

       ]
    };

    this.info={
      title:"Inbox",
      description:"Inbox description",
      translatePath:"Inbox."
    }

    this.loadDueItems();
  }

  loadDueItems(): void {
    this.loadingDueItems = true;
    // Due inside the window (or overdue), the latest first, filtered and ordered on the server: the page
    // used to post a bare { first, rows } body, which is not a page request, and filter what came back.
    const until = new Date(Date.now() + this.DUE_SOON_WINDOW_DAYS * 24 * 60 * 60 * 1000).toISOString();
    forkJoin({
      meetings: this.pageApi.page('Meetings', 1, this.DUE_ITEMS_READ, {
        filters: { To: { value: until, op: 'lte' } }, sort: { field: 'To', dir: 'desc' },
      }).pipe(map(page => page.items)),
      // The user's activities not done yet (Tasks/GetActivityPage; tasks have their own list).
      activities: this.pageApi.action('Tasks', 'GetActivityPage', 1, this.DUE_ITEMS_READ, {
        filters: { Kind: 'activity', Completed: 'false', DueTo: until }, sort: { field: 'duedate', dir: 'desc' },
      }).pipe(
        map(page => page.items.map((r: any) => ({ id: r.id, subject: r.subject, deliveryDate: r.dueDate, activityState: r.status }))),
        catchError(() => of([] as any[])),
      ),
    }).subscribe({
      next: ({ meetings, activities }) => {
        const meetingItems: DueItem[] = (meetings || []).map((m: any) => this.toDueItem(m, 'Meeting'));
        const activityItems: DueItem[] = (activities || []).map((a: any) => this.toDueItem(a, 'Activity'));

        this.dueItems = [...meetingItems, ...activityItems]
          .filter(item => this.isDueOrOverdue(item))
          .sort((a, b) => (a.dueDate?.getTime() ?? 0) - (b.dueDate?.getTime() ?? 0));

        this.loadingDueItems = false;
      },
      error: () => {
        this.dueItems = [];
        this.loadingDueItems = false;
      }
    });
  }

  private toDueItem(raw: any, sourceType: DueItem['sourceType']): DueItem {
    const rawDate = sourceType === 'Meeting'
      ? (raw.to || raw.from)
      : (raw.deliveryDate || raw.nextIntermediateDate || raw.startDateTime);
    // Server times are UTC (a zone-less one too); shown in the viewer's own time.
    const dueDate = parseServerTimestamp(rawDate);
    const isValidDate = !!dueDate && !isNaN(dueDate.getTime());

    return {
      id: raw.id,
      title: sourceType === 'Meeting' ? (raw.title || '(Untitled meeting)') : (raw.subject || '(Untitled activity)'),
      sourceType,
      status: sourceType === 'Activity' ? (raw.activityState || '') : '',
      dueDate: isValidDate ? dueDate : null,
      overdue: isValidDate ? dueDate!.getTime() < Date.now() : false
    };
  }

  private isDueOrOverdue(item: DueItem): boolean {
    if (this.isFinished(item)) { return false; }
    if (!item.dueDate) { return false; }

    const windowMs = this.DUE_SOON_WINDOW_DAYS * 24 * 60 * 60 * 1000;
    return item.dueDate.getTime() <= Date.now() + windowMs;
  }

  private isFinished(item: DueItem): boolean {
    const status = (item.status || '').trim().toLowerCase();
    return status === 'completed' || status === 'closed' || status === 'done' || status === 'cancelled';
  }

  openDueItem(item: DueItem): void {
    const basePath = item.sourceType === 'Meeting' ? '/crm/meetings/view' : '/crm/activities/view';
    this.router.navigate([basePath, item.id]);
  }

  onEventChange(event:any){
if(event.operationType==this.operation.add)
{

}
if(event.operationType==this.operation.update)
{

}

if(event.operationType==this.operation.delete)
{
  this.confirmDelete(event.item)
}
if(event.operationType==this.operation.otherOperation)
{
  this.acceptMail(event.item)
}
if(event.operationType==this.operation.otherOperation2)
{
  this.openAssignDialog(event.item)
}
if(event.operationType==this.operation.otherOperation3)
{
  this.finishMail(event.item)
}

  }

  acceptMail(item: any): void {
    if (item.isAccepted) { return; }
    this.dataService.accept(item.id).subscribe({
      next: () => {
        item.isAccepted = true;
        this.messageService.add({ severity: 'success', summary: 'Accepted', detail: 'Item accepted successfully.' });
      },
      error: (error: any) => {
        this.messageService.add({ severity: 'error', summary: 'Error', detail: extractApiErrorMessage(error, 'Failed to accept item.') });
      }
    });
  }

  openAssignDialog(item: any): void {
    this.itemToAssign = item;
    this.selectedAssignee = item.toUserId || null;
    this.displayAssignDialog = true;
    if (!this.assignableUsers.length) {
      this.dataService.getAssignableUsers().subscribe({
        next: (users) => { this.assignableUsers = users; },
        error: (error: any) => {
          this.messageService.add({ severity: 'error', summary: 'Error', detail: extractApiErrorMessage(error, 'Failed to load users to assign.') });
        }
      });
    }
  }

  confirmAssign(): void {
    if (!this.itemToAssign || !this.selectedAssignee) { return; }
    const item = this.itemToAssign;
    this.dataService.edit(item.id, { ...item, toUserId: this.selectedAssignee }).subscribe({
      next: () => {
        item.toUserId = this.selectedAssignee;
        this.displayAssignDialog = false;
        this.messageService.add({ severity: 'success', summary: 'Assigned', detail: 'Item assigned successfully.' });
      },
      error: (error: any) => {
        this.messageService.add({ severity: 'error', summary: 'Error', detail: extractApiErrorMessage(error, 'Failed to assign item.') });
      }
    });
  }

  finishMail(item: any): void {
    if (item.isFinished) { return; }
    this.dataService.edit(item.id, { ...item, isFinished: true }).subscribe({
      next: () => {
        item.isFinished = true;
        this.messageService.add({ severity: 'success', summary: 'Finished', detail: 'Item marked as finished.' });
      },
      error: (error: any) => {
        this.messageService.add({ severity: 'error', summary: 'Error', detail: extractApiErrorMessage(error, 'Failed to finish item.') });
      }
    });
  }


  getSevedItems(event:any){
    if(event.operation==this.operation.add)
    {
      this.customGrid.addnewItem(event.item);

    }
    if(event.operation==this.operation.update)
   { 
    this.customGrid.updateItem(event.item,event.item.id)
   }
   
  }
  confirmDelete(item:any) {
    this.confirmationService.confirm({
        message: 'Are you sure that you want to proceed?',
        header: 'Confirmation',
        icon: 'pi pi-exclamation-triangle',
        accept: () => {
          this.dataService.delete(item.id).subscribe({
            next: () => {
          this.customGrid.deleteItem(item)
               
              this.messageService.add({ severity: 'success', summary: 'Success', detail: 'Record Deleted Successfully' });
            
            }, error: (error: any) => {
              this.messageService.add({ severity: 'error', summary: 'Error', detail: extractApiErrorMessage(error, 'Failed to delete item.') });
            }
          });
         },
        reject: (type:any) => {
            switch (type) {
                case ConfirmEventType.REJECT:
                    this.messageService.add({ severity: 'error', summary: 'Rejected', detail: 'You have rejected' });
                    break;
                case ConfirmEventType.CANCEL:
                    this.messageService.add({ severity: 'warn', summary: 'Cancelled', detail: 'You have cancelled' });
                    break;
            }
        }
    });
  }


}
