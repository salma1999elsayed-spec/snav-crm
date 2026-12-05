import { Component, EventEmitter, OnInit, Output } from '@angular/core';
import { FormGroup, FormBuilder, Validators } from '@angular/forms';
import { MessageService } from 'primeng/api';
import { leads } from 'src/app/pages/CRM/leads/leads';
import { cellOperations } from '../../../../shared/custom-grid/custom-grid-models/CellOperations';
import { DorpdownItem } from 'src/app/core/model/dorpdown-item';
import { LeadsService } from 'src/app/pages/CRM/leads/leads.service';

@Component({
  selector: 'app-add-leads',
  templateUrl: './add-leads.component.html',
  styleUrls: ['./add-leads.component.css']
})
export class AddLeadsComponent implements OnInit {
  form!:FormGroup;
  operation=cellOperations
@Output() onfinished = new EventEmitter<{operation:cellOperations,item:leads}>();

showDailog=false
visible:boolean=false
viewMode=false;
operationType:any;
status:DorpdownItem[]=[]



editId:any
  constructor(private service:LeadsService,
    private messageService :MessageService,
    private formBuilder: FormBuilder,
      
    ) {
   }

  ngOnInit() {
    
        this.form = this.formBuilder.group({
          status: [{value:'',disabled:false}, Validators.required],

       });
      

       this.getDropdownItems()
  }

  
  getDropdownItems(){
    this.service.getState().subscribe({
      next: (res) => {    
this.status=res
      }, error: (error: any) => {
        this.messageService.add({ severity: 'error', summary: 'Error', detail: error.error });
      }
    })
  }
onSave(){
   
  if(this.form.valid)
  {
   
  let value = this.form.value;
  
      let data = {
        id:this.editId,
        leadStateId: value.status,
       

      } ;
      ;
     
        this.service.changeState(data).subscribe({
          next: (res) => {
            this.showDailog=false
           // data.id=res.id
            //this.onfinished.emit({operation:this.operation.otherOperation3,item:data})
             
            this.messageService.add({ severity: 'success', summary: 'Success', detail: 'Record update Successfully' });
            this.form.reset();
          }, error: (error: any) => {
            this.messageService.add({ severity: 'error', summary: 'Error', detail: error.error });
          }
        });
      
    

    }
}
cancel(){
  this.showDailog=false

  this.form.reset()
}
ShowDailog(operation:cellOperations,item?:leads){
  this.editId=item?.id
  this.operationType=operation;

  if(this.operationType==this.operation.otherOperation2)
  {
 this.form.get('status')?.disable()

 
  }else{
   this.form.get('status')?.enable()
  

  }
   
  if(!(this.operationType==this.operation.add)){
    this.editId=item?.id
    this.form.patchValue({

      status: item?.status,
      description: item?.description,
      arabicDescription: item?.arabicDescription,
      amount: item?.amount,
      expectedCloseDate:item?.expectedCloseDate,
      account:item?.account,
      assignTo:item?.assignTo, 
      currency:item?.currency,
      leadSources:item?.leadSources,
      leadType:item?.leadType,
      note:item?.note,
      
    

     
     });

  }
  else{
    this.form.reset()
  }

  this.showDailog=true

}



 
}
