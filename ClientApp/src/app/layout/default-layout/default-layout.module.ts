import { RouterModule } from '@angular/router';
import { NgModule } from '@angular/core';
import { CommonModule } from '@angular/common';
import { DefaultLayoutComponent } from './default-layout.component';
import { HeaderComponent } from './header/header.component';
import { SidebarComponent } from './sidebar/sidebar.component';
import { UserModule } from 'src/app/common/user/user.module';
import { LanguageModule } from 'src/app/common/language/language.module';
import { NotificationModule } from 'src/app/common/notification/notification.module';
import { TabViewModule } from 'primeng/tabview';
import { SidebarModule } from 'primeng/sidebar';
import { ButtonModule } from 'primeng/button';
import { ContextMenuModule } from 'primeng/contextmenu';
import {SharedModule} from "../../shared/shared.module";
import { CrmBreadcrumbComponent } from '../crm-breadcrumb/crm-breadcrumb.component';

@NgModule({
  declarations: [
    DefaultLayoutComponent,
    HeaderComponent,
    SidebarComponent,

  ],
    imports: [
        CommonModule,
        RouterModule,
        UserModule,
        LanguageModule,
        NotificationModule,
        TabViewModule,
        SidebarModule,
        ButtonModule,
        ContextMenuModule,
        SharedModule,
        CrmBreadcrumbComponent
    ],
  exports:[
    DefaultLayoutComponent
  ]
})
export class DefaultLayoutModule { }
