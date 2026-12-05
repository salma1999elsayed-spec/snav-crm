import { NgModule } from '@angular/core';
import { CommonModule } from '@angular/common';
import { FormsModule } from '@angular/forms';
import { RouterModule } from '@angular/router';
import { DashboardRoutingModule } from './dashboard-routing.module';
import { SharedModule } from 'primeng/api';
import { DashboardComponent } from './dashboard.component';

import { NgApexchartsModule } from 'ng-apexcharts';
import { DropdownModule } from 'primeng/dropdown';
import { CalendarModule } from 'primeng/calendar';
import { ButtonModule } from 'primeng/button';
import { TooltipModule } from 'primeng/tooltip';
import { CrmDatePipe } from '../shared/crm-date.pipe';
import { provideCrmTextWrap } from '../shared/text-wrap/crm-text-wrap';
import { provideLegacyDeviceDataCleanup } from '../shared/legacy-device-data-cleanup';

@NgModule({
  // Long notes and descriptions wrap on every page of the module (crm-text-wrap, crm-text-break).
  providers: [provideCrmTextWrap(), provideLegacyDeviceDataCleanup()],
  declarations: [
    DashboardComponent
  ],
  imports: [CrmDatePipe, 
    CommonModule,
    FormsModule,
    RouterModule,
    DashboardRoutingModule,
    SharedModule,
    NgApexchartsModule,
    DropdownModule,
    CalendarModule,
    ButtonModule,
    TooltipModule
  ]
})
export class DashboardModule { }
