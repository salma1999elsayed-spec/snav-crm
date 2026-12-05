import { Component, EventEmitter, OnInit, Output } from '@angular/core';
import { FormGroup, FormBuilder, Validators, ValidatorFn, AbstractControl, ValidationErrors } from '@angular/forms';
import { ActivatedRoute, Router } from '@angular/router';
import { MessageService } from 'primeng/api';
import { leads } from 'src/app/pages/CRM/leads/leads';
import { cellOperations } from '../../../../shared/custom-grid/custom-grid-models/CellOperations';
import { MeetingsService } from '../meetings.service';
import { parseServerTimestamp } from '../../crm-payload.util';

@Component({
  selector: 'app-view-edit-meetings',
  templateUrl: './view-edit-meetings.component.html',
  styleUrls: ['./view-edit-meetings.component.css']
})
export class ViewEditMeetingsComponent implements OnInit {

  operation=cellOperations
@Output() onfinished = new EventEmitter<{operation:cellOperations,item:leads}>();


visible:boolean=false
showstateDailog=false
viewMode=false;
operationType:any;
form!:FormGroup;
editId:any
editMode:boolean=false
itemData?:MeetingsService
isView=false

// Backend confirmed via swagger: UpdateMeetingRequest6 has no meetingUrl field at all —
// it can only be set at creation (CreateMeetingRequest6). So the provider/URL picker is
// only meaningful when creating a new meeting; on edit/view it's shown read-only.
meetingProviders = [
  { label: 'Auto-generate (Jitsi Meet, free)', value: 'jitsi' },
  { label: 'Microsoft Teams', value: 'teams' },
  { label: 'Zoom', value: 'zoom' },
  { label: 'Google Meet', value: 'meet' },
  { label: 'Other', value: 'other' },
];
existingMeetingUrl: string | null = null;


  constructor(private service:MeetingsService,
    private messageService :MessageService,
    private formBuilder: FormBuilder,
    private route: ActivatedRoute,
    private router: Router
    
      
    ) {
   }

  ngOnInit() {
    
        this.form = this.formBuilder.group({
          title: [{value:'',disabled:false}, Validators.required],
          description: [{value:'',disabled:false}, Validators.required],
          contactId: [{ value: '', disabled: false} , Validators.required,
          ],
          from: [{value:'',disabled:false}, Validators.required],
          to: [{value:'',disabled:false}, Validators.required],
          meetingProvider: ['jitsi'],
          meetingUrl: [{value:'',disabled:false}],

       },
       {
        validators: [
          dateAfterDateOfBirthValidator(),
          manualMeetingUrlRequiredValidator(),
        ],
      });
       this.checkEditMode()

      }

      onProviderChange(): void {
        // Auto-generate mode: the manual URL field isn't used, so clear anything
        // left over from a previous manual-provider selection.
        if (this.form.get('meetingProvider')?.value === 'jitsi') {
          this.form.get('meetingUrl')?.setValue('');
        }
      }

      // Best-effort, display-only classification of an existing meeting's URL — used in
      // edit/view mode since the Update endpoint can't change meetingUrl at all (see the
      // note on meetingProviders above), so there's nothing to let the user pick there.
      private detectProvider(url: string): string {
        const u = url.toLowerCase();
        if (u.includes('jit.si')) return 'Jitsi Meet';
        if (u.includes('teams.microsoft.com')) return 'Microsoft Teams';
        if (u.includes('zoom.us')) return 'Zoom';
        if (u.includes('meet.google.com')) return 'Google Meet';
        return 'Other';
      }

           generateJitsiUrl(title: string): string {
            // Create a URL-friendly room name from the title
            const roomName = title.toLowerCase().replace(/\s+/g, '-').replace(/[^a-z0-9-]/g, '');
            
            // Add a random string to ensure uniqueness
            const randomString = Math.random().toString(36).substring(2, 8);
            
            return `https://meet.jit.si/${roomName}-${randomString}`;
          }
    onSave(){
       
      if(this.form.valid)
      {
     
      let value = this.form.value;
          let data = {
            id:value.id,

            title: value?.title,
            description: value?.description,
            contactId: value?.contactId,
            from:value?.from,
            to:value?.to,
       
        
    
          } as any;

          if(!this.editMode)
        {
          data.meetingUrl = value.meetingProvider === 'jitsi'
            ? this.generateJitsiUrl(data.title)
            : value.meetingUrl;

            this.service.add(data).subscribe({
              next: (res) => {
                data.id=res.id
               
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
      this.route.params.subscribe(params => {
        const id = params['id'];
        if(id){
          this.editMode=true
          this.service.getById(id).subscribe({
            next: (res) => {
             const value = res;
             this.form.patchValue({

              description: value?.description,
              title: value?.title,
              // The moments the server holds: read any other way, saving this form moves the meeting.
              from: parseServerTimestamp(value?.from) ?? "",
              to: parseServerTimestamp(value?.to) ?? "",
               contactId:value.contactId

           });
           this.existingMeetingUrl = value?.meetingUrl || null;
           // Not editable — the Update endpoint's DTO has no meetingUrl field at all,
           // so nothing typed into this control could ever be saved.
           this.form.get('meetingUrl')?.disable();
           this.form.get('meetingProvider')?.disable();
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
          // FormGroup.reset() with no argument nulls out every control, including
          // meetingProvider's 'jitsi' default from initForm() — left as reset() alone,
          // a new meeting saved without touching the provider dropdown would silently
          // get no meetingUrl at all (onSave's meetingProvider === 'jitsi' check would
          // see null instead, and fall through to the empty manual meetingUrl field).
          this.form.reset({ meetingProvider: 'jitsi' })
          this.editMode=false
        }
    
        
      });
     
       
     
     
    }
    
    
    goBack() {
      this.router.navigate(['/crm/meetings']);
    }
   
    }
    
      

    export function dateAfterDateOfBirthValidator(): ValidatorFn {
      return (control: AbstractControl): ValidationErrors | null => {
        const formGroup = control as FormGroup;
        const from = formGroup.get('from')?.value;
        const to = formGroup.get('to')?.value;
    
        if (
          from &&
          to &&
          new Date(from) > new Date(to)
        ) {
          return { fromdateAftertoDate: true };
        }
        return null;
      };
    }

    const URL_PATTERN = /^https?:\/\/[^\s]+$/i;

    export function manualMeetingUrlRequiredValidator(): ValidatorFn {
      return (control: AbstractControl): ValidationErrors | null => {
        const formGroup = control as FormGroup;
        const provider = formGroup.get('meetingProvider')?.value;
        const url = formGroup.get('meetingUrl')?.value;

        if (provider && provider !== 'jitsi') {
          if (!url || !URL_PATTERN.test(url)) {
            return { meetingUrlRequired: true };
          }
        }
        return null;
      };
    }