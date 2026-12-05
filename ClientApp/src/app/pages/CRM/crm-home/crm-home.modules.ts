import {NgModule} from "@angular/core";
import {CommonModule} from "@angular/common";
import { CrmHomeComponent } from "./crm-home.component";
import { CrmHomeRoutes } from "./crm-home.routing";
import { SharedModule } from "src/app/shared/shared.module";
import { FieldsetModule } from "primeng/fieldset";
import { provideCrmTextWrap } from '../shared/text-wrap/crm-text-wrap';
import { provideLegacyDeviceDataCleanup } from '../shared/legacy-device-data-cleanup';




@NgModule({
  // Long notes and descriptions wrap on every page of the module (crm-text-wrap, crm-text-break).
  providers: [provideCrmTextWrap(), provideLegacyDeviceDataCleanup()],
  imports: [
    CommonModule, CrmHomeRoutes,
   SharedModule ,
       FieldsetModule,
  ],
  declarations: [
    CrmHomeComponent 
   ]

})

export class CrmHomeModule {}
