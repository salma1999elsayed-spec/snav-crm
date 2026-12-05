import { Component, EventEmitter, OnInit, Output } from '@angular/core';
import { FormGroup, FormBuilder, Validators } from '@angular/forms';
import { ActivatedRoute, Router } from '@angular/router';
import { MessageService } from 'primeng/api';
import { ActivityTask } from 'src/app/pages/CRM/activities/activity-task';
import { cellOperations } from '../../../../shared/custom-grid/custom-grid-models/CellOperations';
import { DorpdownItem } from 'src/app/core/model/dorpdown-item';
import { ActivitiesService } from 'src/app/pages/CRM/activities/activities.service';

@Component({
  selector: 'app-add-activities',
  templateUrl: './add-activities.component.html',
  styleUrls: ['./add-activities.component.css']
})
export class AddActivitiesComponent implements OnInit {
  form!:FormGroup;
  operation=cellOperations
@Output() onfinished = new EventEmitter<{operation:cellOperations,item:ActivityTask}>();

showDailog=false
visible:boolean=false
viewMode=false;
operationType:any;
status:DorpdownItem[]=[]
editMode:boolean=false
itemData?:ActivitiesService
isView=false
editId:any
activityId:any;
  constructor(private service:ActivitiesService,
    private messageService :MessageService,
    private formBuilder: FormBuilder,
    private route: ActivatedRoute,
    private router: Router
    
      
    ) {
   }

  ngOnInit() {
    
        this.form = this.formBuilder.group({
          description: [{value:'',disabled:false}, Validators.required],
          arabicDescription: [{value:'',disabled:false}, Validators.required],
          deliveryDate: [{value:'',disabled:false}, Validators.required],
          assignedTo: [{value:'',disabled:false}, Validators.required],
          taskPriority: [{value:'',disabled:false}, Validators.required],


       });
       this.checkEditMode()
      

  
      }
      
    
    
    onSave(){
       
      if(this.form.valid)
      {
       
      let value = this.form.value;
          let data = {
           id:value.id,
                    description: value?.description,
                    arabicDescription: value?.arabicDescription,
                    deliveryDate: value?.deliveryDate,
                    assignedTo:value?.assignedTo,
                      code: "string",
                      taskPriorityId: value?.taskPriority,
                      activityId:  this.activityId,
                      attachedFileName: "string"
                    
           
    
          } as ActivityTask;
          if(!this.editMode)
        {
            this.service.addTask(data).subscribe({
              next: () => {
                this.messageService.add({ severity: 'success', summary: 'Success', detail: 'Record Added Successfully' });
                this.form.reset();
                setTimeout(() => {
                  this.goBack();
                }, 1000);
              }, error: (error: any) => {
                this.messageService.add({ severity: 'error', summary: 'Error', detail: error.error });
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
                this.messageService.add({ severity: 'error', summary: 'Error', detail: error.error });
              }
            });
          }
    
        }
    }
    checkEditMode(){
      // This form is only ever reached via `addTask/:id`, where :id is the parent
      // Activity's id (used below), not an existing Task to load for editing —
      // there is no "edit an existing task" route into this component.
      this.route.params.subscribe(params => {
        this.activityId = params['id'];
      });
    }
    
    
    goBack() {
      this.router.navigate(['/crm/activities']);
    }
    }
    
    
