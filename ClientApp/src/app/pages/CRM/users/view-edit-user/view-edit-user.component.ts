import { Component, EventEmitter, OnInit, Output } from '@angular/core';
import { FormGroup, FormBuilder, Validators } from '@angular/forms';
import { ActivatedRoute, Router } from '@angular/router';
import { MessageService } from 'primeng/api';
import { leads } from 'src/app/pages/CRM/leads/leads';
import { cellOperations } from '../../../../shared/custom-grid/custom-grid-models/CellOperations';
import { UsersService } from '../Users.service';
import { BaseComponent } from 'src/app/shared/base/base.component';
import { RoleService, roleTree } from '../role.service';
@Component({
  selector: 'app-view-edit-user',

  templateUrl: './view-edit-user.component.html',
  styleUrl: './view-edit-user.component.scss'
})
export class ViewEditUserComponent  extends BaseComponent implements OnInit  {

  operation=cellOperations
@Output() onfinished = new EventEmitter<{operation:cellOperations,item:leads}>();


visible:boolean=false
showstateDailog=false
viewMode=false;
operationType:any;
form!:FormGroup;
editId:any
editMode:boolean=false
itemData?:UsersService
isView=false
/** The role hierarchy as indented options. */
roleOptions: { label: string; value: string }[] = []


  constructor(private service:UsersService,
     messageService :MessageService,
    private formBuilder: FormBuilder,
    private route: ActivatedRoute,
    private router: Router,
    private roleService: RoleService,
    
      
    ) {
      super(messageService);
   }

  ngOnInit() {

        this.form = this.formBuilder.group({
          userId: [{value:'',disabled:false}, Validators.required],
          managerUserId: [{value:'',disabled:false}, Validators.required],
          // The CRM role: optional, it places the user in the hierarchy for visibility and discount approvals.
          roleId: [{ value: '', disabled: false }],
          departmentId: [{ value: '', disabled: false} , Validators.required, 
          ],
          
          
       },
       );
       this.checkEditMode()
       this.roleService.list().subscribe({
         next: roles => this.roleOptions = roleTree(roles ?? []).map(r => ({ label: `${'— '.repeat(r.depth)}${r.name}`, value: r.id })),
         error: () => this.roleOptions = [],
       });

      }

    onSave(){
       
      if(this.form.valid)
      {
     
      let value = this.form.value;
          let data = {
            userId: value.userId,
            managerUserId: value.managerUserId,
            departmentId:value.departmentId,
            // "" clears the role on the server; leaving it out would keep the old one.
            roleId: value.roleId || '',
            id:value.id,

         
        
    
          } ;
          if(!this.editMode)
        {
            this.service.add(data).subscribe({
              next: (res) => {
                data.id=res.id
         
                this.messageService.add({ severity: 'success', summary: 'Success', detail: 'Record Added Successfully' });
                this.form.reset();
                setTimeout(() => {
                  this.goBack();
                }, 1000);
                            },
                error: (error: any) => {
                this.errorMessage(error);
              }
            });
          }
          else{
            this.service.edit(this.editId,data).subscribe({
              next: () => {
            
                this.messageService.add({ severity: 'success', summary: 'Success', detail: 'Record Updated Successfully' });
                this.form.reset();
                setTimeout(() => {
                  this.goBack();
                }, 1000);
                     },
                 error: (error: any) => {
               this.errorMessage(error);
              }
            });
          }
    
        }
    }
    checkEditMode(){
      this.route.params.subscribe(params => {
        const id = params['id'];
        if(id){
          this.editMode=true
          this.service.getById(id).subscribe({
            next: (res) => {
             const value = res;
             this.form.patchValue({
              userId: value.userId,
              managerUserId: value.managerUserId,
              departmentId:value.departmentId,
              roleId: value.roleId ?? '',
              id:value.id,
              
              
           });
           if (this.route.snapshot.url[0].path === 'view') {
            this.isView=true
          this.form.disable();
    
           }
            }, error: (error: any) => {
              this.messageService.add({ severity: 'error', summary: 'Error', detail: error.error });
            }
          });
          this.editId=id
          
          this.editId=id;
        }else{
          this.form.reset()
          this.editMode=false
        }
    
        
      });
     
       
     
     
    }
    
    
    goBack() {
      this.router.navigate(['/crm/users']);
    }
    
 
    }
    
      

