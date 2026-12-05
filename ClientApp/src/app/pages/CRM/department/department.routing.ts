import { Routes, RouterModule } from '@angular/router';
import { DepartmentComponent } from './department.component';
import { ViewEditDepartmentComponent } from './view-edit-department/view-edit-department.component';




const routes: Routes = [
  {
    path: '',
    children: [
    {      path: '', component: DepartmentComponent,},
    {path:'add',component:ViewEditDepartmentComponent, data:{breadcrumb:'Add Department'} },
    {path:'update/:id',component:ViewEditDepartmentComponent, data:{breadcrumb:'Update Department'} },
    {path:'view/:id',component:ViewEditDepartmentComponent, data:{breadcrumb:'View Department'} },

    ]
  }

];
export const departmentRoutes = RouterModule.forChild(routes);
