import { NgModule } from '@angular/core';
import { CommonModule } from '@angular/common';
import { SharedModule } from 'src/app/shared/shared.module';

import { LookupSelectModule } from 'src/app/shared/lookup-select/lookup-select.module';
import { CustomGridModule2 } from "../../../shared/custom-grid/custom-grid.component";
import { ViewEditUserComponent } from './view-edit-user/view-edit-user.component';
import { usersRoutes } from './users.routing';
import { UsersComponent } from './users.component';
import { RolesDialogComponent } from './roles-dialog/roles-dialog.component';
import { provideCrmTextWrap } from '../shared/text-wrap/crm-text-wrap';
import { provideLegacyDeviceDataCleanup } from '../shared/legacy-device-data-cleanup';

    import { ProgressSpinnerModule } from 'primeng/progressspinner';


@NgModule({
  // Long notes and descriptions wrap on every page of the module (crm-text-wrap, crm-text-break).
  providers: [provideCrmTextWrap(), provideLegacyDeviceDataCleanup()],
  declarations: [UsersComponent,ViewEditUserComponent],
  imports: [
     CommonModule, SharedModule, usersRoutes, LookupSelectModule,
        CustomGridModule2,ProgressSpinnerModule, RolesDialogComponent
  ],
  
})
export class UsersModule { }
