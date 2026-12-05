import { NgModule } from '@angular/core';
import { CommonModule } from '@angular/common';
import { SharedModule } from 'src/app/shared/shared.module';
import { InboxComponent } from './inbox.component';
import { InboxRoutes } from './inbox.routing';
import { CrmDatePipe } from '../shared/crm-date.pipe';
import { CustomGridModule2 } from "../../../shared/custom-grid/custom-grid.component";
import { provideCrmTextWrap } from '../shared/text-wrap/crm-text-wrap';
import { provideLegacyDeviceDataCleanup } from '../shared/legacy-device-data-cleanup';



@NgModule({
  // Long notes and descriptions wrap on every page of the module (crm-text-wrap, crm-text-break).
  providers: [provideCrmTextWrap(), provideLegacyDeviceDataCleanup()],
    imports: [CrmDatePipe, 
    CommonModule, SharedModule, InboxRoutes,
    CustomGridModule2
],
    declarations: [InboxComponent]
})
export class InboxModule {


}
