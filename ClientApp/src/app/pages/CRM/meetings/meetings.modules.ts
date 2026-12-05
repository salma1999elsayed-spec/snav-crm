import { NgModule } from '@angular/core';
import { CommonModule } from '@angular/common';
import { ReactiveFormsModule } from '@angular/forms';
import { SharedModule } from 'src/app/shared/shared.module';

import { LookupSelectModule } from 'src/app/shared/lookup-select/lookup-select.module';
import { CustomGridModule2 } from "../../../shared/custom-grid/custom-grid.component";
import { ViewEditMeetingsComponent } from './view-edit-meetings/view-edit-meetings.component';
import { AddLeadsComponent } from './add-meetings/add-leads.component';
import { meetingsRoutes } from './meetings.routing';
import { MeetingsComponent } from './meetings.component';

import { ProgressSpinnerModule } from 'primeng/progressspinner';
import { DialogModule } from 'primeng/dialog';
import { provideCrmTextWrap } from '../shared/text-wrap/crm-text-wrap';
import { provideLegacyDeviceDataCleanup } from '../shared/legacy-device-data-cleanup';

@NgModule({
  // Long notes and descriptions wrap on every page of the module (crm-text-wrap, crm-text-break).
  providers: [provideCrmTextWrap(), provideLegacyDeviceDataCleanup()],
    imports: [
        CommonModule, ReactiveFormsModule, SharedModule, meetingsRoutes, LookupSelectModule,
        CustomGridModule2, ProgressSpinnerModule, DialogModule
    ],
    declarations: [MeetingsComponent, ViewEditMeetingsComponent, AddLeadsComponent]
})
export class MeetingsModule {

}
