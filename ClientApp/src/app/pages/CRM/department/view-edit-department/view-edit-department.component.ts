import { Component, EventEmitter, OnInit, Output } from '@angular/core';
import { FormGroup, FormBuilder, Validators } from '@angular/forms';
import { ActivatedRoute, Router } from '@angular/router';
import { MessageService } from 'primeng/api';
import { leads } from 'src/app/pages/CRM/leads/leads';
import { cellOperations } from '../../../../shared/custom-grid/custom-grid-models/CellOperations';
import { DepartmentService } from '../department.service';
import { BaseComponent } from 'src/app/shared/base/base.component';
@Component({
  selector: 'app-view-edit-department',

  templateUrl: './view-edit-department.component.html',
  styleUrl: './view-edit-department.component.scss'
})
export class ViewEditDepartmentComponent extends BaseComponent implements OnInit {

  operation=cellOperations
@Output() onfinished = new EventEmitter<{operation:cellOperations,item:leads}>();


visible:boolean=false
showstateDailog=false
viewMode=false;
operationType:any;
form!:FormGroup;
editId:any
editMode:boolean=false
itemData?:DepartmentService
isView=false


  constructor(private service:DepartmentService,
     messageService :MessageService,
    private formBuilder: FormBuilder,
    private route: ActivatedRoute,
    private router: Router
    
      
    ) {
      super(messageService)
   }

  ngOnInit() {
    
        this.form = this.formBuilder.group({
          name: [{value:'',disabled:false}, Validators.required],
          managerUserId: [{value:'',disabled:false}, Validators.required],
        
          
       },
      );
       this.checkEditMode()

      }

    onSave(){
       
      if(this.form.valid)
      {
     
      let value = this.form.value;
          let data = {
            id:value.id,

            name: value?.name,
            managerUserId: value?.managerUserId,
        
       
        
    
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
                            }, error: (error: any) => {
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
                     }, error: (error: any) => {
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
          
              name: value?.name,
              managerUserId: value?.managerUserId,
                       });
           if (this.route.snapshot.url[0].path === 'view') {
            this.isView=true
          this.form.disable();
    
           }
            }, error: (error: any) => {
              this.errorMessage(error);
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
      this.router.navigate(['/crm/departments']);
    }
    }
    
      
