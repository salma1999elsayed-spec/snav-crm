import { Component, OnDestroy, OnInit, ViewChild } from '@angular/core';
import { Subscription } from 'rxjs';
import { ConfirmationService, MessageService, ConfirmEventType } from 'primeng/api';
import { cellOperations } from '../../../shared/custom-grid/custom-grid-models/CellOperations';
import { RendererParams } from '../../../shared/custom-grid/custom-grid-models/RendererParams';
import { ColumnConfiguration } from '../../../shared/custom-grid/custom-grid-models/ColumnConfiguration';
import { GridInformation } from '../../../shared/custom-grid/custom-grid-models/GridInformation';
import { CustomGridComponent } from '../../../shared/custom-grid/custom-grid.component';
import { ActivatedRoute, Router } from '@angular/router';
import { UsersService } from './Users.service';
import { CRM_PERMISSIONS, PermissionService } from '../permission/permission.service';
@Component({
  selector: 'app-users',

  templateUrl: './users.component.html',
  styleUrl: './users.component.scss'
})
export class UsersComponent implements OnInit, OnDestroy {
  IsShow:boolean=true;
  columns?: ColumnConfiguration;
  operationType = cellOperations;
  info?: GridInformation;
  operation= cellOperations
    @ViewChild('customGrid') customGrid!: CustomGridComponent;
  // @ViewChild('addDialog') addDialog!: AddLeadsComponent;

      pagePermissions:any;


  constructor(public dataService: UsersService,
private confirmationService:ConfirmationService,
private messageService:MessageService,
private router: Router,
private route: ActivatedRoute,
    private permissionService:PermissionService,

) {
  
}
 loading = true;
 /** The role hierarchy dialog. */
 showRoles = false;

 // ngOnInit is async: the page can be destroyed while the permission checks are still
 // pending, and a request started after that fails against a torn-down injector (NG0205).
 private destroyed = false;

 ngOnDestroy(): void {
   this.destroyed = true;
 }


 async ngOnInit() {
  const [canUpdate, canDelete, canView, canAdd] = await Promise.all([
    this.permissionService.hasPermission(CRM_PERMISSIONS.USER_MANAGEMENT.UPDATE),
    this.permissionService.hasPermission(CRM_PERMISSIONS.USER_MANAGEMENT.DELETE),
    this.permissionService.hasPermission(CRM_PERMISSIONS.USER_MANAGEMENT.GET),
    this.permissionService.hasPermission(CRM_PERMISSIONS.USER_MANAGEMENT.ADD),
  ]);

  this.pagePermissions = { canUpdate, canDelete, canView, canAdd };
  if (this.destroyed) { return; }

  // MyCRM keeps its own users and departments (no external HR company), so the grid offers its actions.
  this.IsShow = true;

      this.columns = {
        columns: [
          { header: "User", field: "user.text" },
          { header: "Manager", field: "managerUser.text" },
          { header: "Department", field: "departmentName" },
        ],

        hasAction: this.IsShow,

        cellRendererParams: ([
          this.pagePermissions.canDelete
            ? { cellOperations: this.operationType.delete, icon: "pi pi-trash" }
            : null,
          this.pagePermissions.canUpdate
            ? { cellOperations: this.operationType.update, icon: "pi pi-pencil" }
            : null,
          this.pagePermissions.canView
            ? { cellOperations: this.operationType.otherOperation2, icon: "pi pi-eye" }
            : null
        ].filter(Boolean) as RendererParams[]),

        headerRendererParams:
          this.IsShow && this.pagePermissions.canAdd
            ? [{ cellOperations: this.operationType.add, icon: "pi pi-plus", label: "Add New" }]
            : []
      };
  this.loading = false;

  this.info = {
    title: "Users",
    description: "Users",
    translatePath: "Users."
  };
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


}






