import { Component, OnInit, ViewChild } from '@angular/core';
import { ConfirmationService, MessageService, ConfirmEventType } from 'primeng/api';
import { cellOperations } from '../../../shared/custom-grid/custom-grid-models/CellOperations';
import { RendererParams } from '../../../shared/custom-grid/custom-grid-models/RendererParams';
import { ColumnConfiguration } from '../../../shared/custom-grid/custom-grid-models/ColumnConfiguration';
import { GridInformation } from '../../../shared/custom-grid/custom-grid-models/GridInformation';
import { CustomGridComponent } from '../../../shared/custom-grid/custom-grid.component';
import { ActivatedRoute, Router } from '@angular/router';
import { MeetingsService } from './meetings.service';
import { CRM_PERMISSIONS, PermissionService } from '../permission/permission.service';

@Component({
  selector: 'app-meetings',
  templateUrl: './meetings.component.html',
  styleUrls: ['./meetings.component.css']
})
export class MeetingsComponent implements OnInit {

  columns?: ColumnConfiguration;
  operationType = cellOperations;
  info?: GridInformation;
  operation= cellOperations
    @ViewChild('customGrid') customGrid!: CustomGridComponent;
  // @ViewChild('addDialog') addDialog!: AddLeadsComponent;

  
    pagePermissions:any;

  constructor(public dataService: MeetingsService,
private confirmationService:ConfirmationService,
private messageService:MessageService,
private router: Router,
private route: ActivatedRoute,
    private permissionService:PermissionService,

) {
  
}
 loading = true;

async ngOnInit() {
  const [canView, canUpdate, canAdd, canDelete] = await Promise.all([
    this.permissionService.hasPermission(CRM_PERMISSIONS.MEETINGS.GET),
    this.permissionService.hasPermission(CRM_PERMISSIONS.MEETINGS.UPDATE),
    this.permissionService.hasPermission(CRM_PERMISSIONS.MEETINGS.ADD),
    this.permissionService.hasPermission(CRM_PERMISSIONS.MEETINGS.DELETE)
  ]);

  this.pagePermissions = { canView, canUpdate, canAdd, canDelete };

  this.columns = {
    columns: [
      { header: "Title", field: "title" },
      { header: "Description", field: "description" },
      { header: "Contact", field: "contactName" },
      { header: "From Date", field: "from" },
      { header: "To Date", field: "to" }
    ],

    hasAction: true,

    cellRendererParams: ([
      canDelete
        ? { cellOperations: this.operationType.delete, icon: "pi pi-trash" }
        : null,
      canUpdate
        ? { cellOperations: this.operationType.update, icon: "pi pi-pencil" }
        : null,
      canView
        ? { cellOperations: this.operationType.otherOperation2, icon: "pi pi-eye" }
        : null,
      
         { cellOperations: this.operationType.otherOperation3, icon: "pi pi-clone", label: "Copy Meeting URL" }
       
    ].filter(Boolean) as RendererParams[]),

    headerRendererParams: canAdd
      ? [{ cellOperations: this.operationType.add, icon: "pi pi-plus", label: "Add New" }]
      : []
  };

  this.info = {
    title: "Meetings",
    description: "Meetings",
    translatePath: "Meetings."
  };

  this.loading = false;
}

  onEventChange(event:any){
    if(event.operationType==this.operation.add)
    {
    
      this.router.navigate(['add'], { relativeTo: this.route });
         
    
    }
    if(event.operationType==this.operation.update)
    {
      this.router.navigate(['update/'+event.item.id], { relativeTo: this.route });
    
    }
    
    if(event.operationType==this.operation.delete)
    {
      this.confirmDelete(event.item)
    }
    if(event.operationType==this.operation.otherOperation2)
       { 
        this.router.navigate(['view/'+event.item.id], { relativeTo: this.route });
      }
      if(event.operationType==this.operation.otherOperation3)
        { 
        // this.router.navigate(['view/'+event.item.id], { relativeTo: this.route });
         this.copyToClipboard(event.item.meetingUrl);
       }
    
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
              this.messageService.add({ severity: 'error', summary: 'Error', detail: error.error });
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
  
  navigateToOtherRoute(id:any,page:string ){
    this.router.navigate([page, id], { relativeTo: this.route });
  }
  copyToClipboard(textToCopy: any) {
    // This meeting has no URL (e.g. it predates the auto-generated Jitsi link, or
    // the Update endpoint's DTO doesn't carry meetingUrl so it can only ever be set
    // at creation). Previously this still reported "copied to clipboard" even though
    // nothing usable was copied, with no visible URL anywhere to check against.
    if (!textToCopy) {
      this.messageService.add({ severity: 'warn', summary: 'No Meeting URL', detail: 'This meeting has no meeting URL to copy.' });
      return;
    }
    navigator.clipboard.writeText(textToCopy).then(() => {
      this.messageService.add({ severity: 'success', summary: 'Copied', detail: `Meeting URL copied to clipboard: ${textToCopy}` });
    }).catch(err => {
      console.error('Failed to copy text', err);
      this.messageService.add({ severity: 'error', summary: 'Error', detail: 'Failed to copy meeting URL to clipboard.' });
    });
  }

}






