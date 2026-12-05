import { NgModule } from '@angular/core';
import { CommonModule } from '@angular/common';
import { SharedModule } from 'src/app/shared/shared.module';

import { LookupSelectModule } from 'src/app/shared/lookup-select/lookup-select.module';
import { CustomGridModule2 } from "../../../shared/custom-grid/custom-grid.component";
import { DepartmentComponent } from './department.component';
import { ViewEditDepartmentComponent } from './view-edit-department/view-edit-department.component';
import { departmentRoutes } from './department.routing';
import { provideCrmTextWrap } from '../shared/text-wrap/crm-text-wrap';
import { provideLegacyDeviceDataCleanup } from '../shared/legacy-device-data-cleanup';

    import { ProgressSpinnerModule } from 'primeng/progressspinner';



@NgModule({
  // Long notes and descriptions wrap on every page of the module (crm-text-wrap, crm-text-break).
  providers: [provideCrmTextWrap(), provideLegacyDeviceDataCleanup()],
   declarations: [DepartmentComponent,ViewEditDepartmentComponent],
    imports: [
       CommonModule, SharedModule, departmentRoutes, LookupSelectModule,
          CustomGridModule2,ProgressSpinnerModule
    ],
})
export class DepartmentModule { }
