import { NgModule } from '@angular/core';
import { CommonModule } from '@angular/common';
import { SharedModule } from 'src/app/shared/shared.module';
import { LeadsRoutes } from './leads.routing';
import { LeadsComponent } from './leads.component';
import { ViewEditLeadsComponent } from './view-edit-leads/view-edit-leads.component';
import { LookupSelectModule } from 'src/app/shared/lookup-select/lookup-select.module';
import { CustomGridModule2 } from "../../../shared/custom-grid/custom-grid.component";
import { ProgressSpinnerModule } from 'primeng/progressspinner';
import { InputTextareaModule } from 'primeng/inputtextarea';
import { KeyFilterModule } from 'primeng/keyfilter';
import { LeadDetailComponent } from './lead-detail/lead-detail.component';
import { LeadsListComponent } from './leads-list/lead-list.component';
import { CrmHomeComponent } from './home/home.component';
import { ServiceComponent } from './service/service.component';
import { KnowledgeComponent } from './knowlegde/knowlegde.component';
import { provideCrmTextWrap } from '../shared/text-wrap/crm-text-wrap';
import { provideLegacyDeviceDataCleanup } from '../shared/legacy-device-data-cleanup';
@NgModule({
  // Long notes and descriptions wrap on every page of the module (crm-text-wrap, crm-text-break).
  providers: [provideCrmTextWrap(), provideLegacyDeviceDataCleanup()],
    imports: [
        CommonModule,
        SharedModule,
        LeadsRoutes,
        LookupSelectModule,
        KeyFilterModule,
        CustomGridModule2,
        ProgressSpinnerModule,
        InputTextareaModule,
        LeadDetailComponent,
        LeadsListComponent,
        CrmHomeComponent,
        ServiceComponent,
        KnowledgeComponent,
        LeadsComponent

    ],
    declarations: [
        ViewEditLeadsComponent]
})
export class LeadsModule { }

