import { NgModule } from '@angular/core';
import { CommonModule } from '@angular/common';
import { RouterModule } from '@angular/router';
import { SharedModule } from 'src/app/shared/shared.module';
import { ActivitiesComponent } from './activities.component';
import { ActivitiesRoutes } from './activities.routing';
import { ViewEditActivitiesComponent } from './view-edit-activities/view-edit-activities.component';
import { AddActivitiesComponent } from './add-activities/add-activities.component';
import { LookupSelectModule } from 'src/app/shared/lookup-select/lookup-select.module';
import { ProgressSpinnerModule } from 'primeng/progressspinner';
import { SidebarModule } from 'primeng/sidebar';
import { ButtonModule } from 'primeng/button';
import { InputTextModule } from 'primeng/inputtext';
import { InputTextareaModule } from 'primeng/inputtextarea';
import { TooltipModule } from 'primeng/tooltip';
import { ActivityAttendeesComponent } from './activity-attendees/activity-attendees.component';
import { CrmDescriptionComponent } from '../shared/description/crm-description.component';
import { CrmDatePipe } from '../shared/crm-date.pipe';
import { CrmRecordPickerComponent } from '../shared/record-picker/crm-record-picker.component';
import { provideCrmTextWrap } from '../shared/text-wrap/crm-text-wrap';
import { provideLegacyDeviceDataCleanup } from '../shared/legacy-device-data-cleanup';



@NgModule({
  // Long notes and descriptions wrap on every page of the module (crm-text-wrap, crm-text-break).
  providers: [provideCrmTextWrap(), provideLegacyDeviceDataCleanup()],
    imports: [CrmDatePipe, 
    CrmDescriptionComponent,
    CommonModule, RouterModule, SharedModule, ActivitiesRoutes, LookupSelectModule,
    ProgressSpinnerModule, SidebarModule, ButtonModule, InputTextModule, InputTextareaModule, TooltipModule,
    ActivityAttendeesComponent, CrmRecordPickerComponent,
],
    declarations: [ActivitiesComponent,ViewEditActivitiesComponent,AddActivitiesComponent]
})
export class ActivitiesModule {


}
