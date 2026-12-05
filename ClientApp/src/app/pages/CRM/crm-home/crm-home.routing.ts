import { Routes, RouterModule } from '@angular/router';
import { CrmHomeComponent } from './crm-home.component';

const routes: Routes = [
 
  {
    path:'',component:CrmHomeComponent,data:{breadcrumb:'CRM'}
  },
 
];

export const CrmHomeRoutes = RouterModule.forChild(routes);
