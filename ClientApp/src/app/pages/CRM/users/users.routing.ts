import { Routes, RouterModule } from '@angular/router';
import { UsersComponent } from './users.component';
import { ViewEditUserComponent } from './view-edit-user/view-edit-user.component';



const routes: Routes = [
  {
    path: '',
    children: [
    {      path: '', component: UsersComponent,},
    {path:'add',component:ViewEditUserComponent, data:{breadcrumb:'Add user'} },
    {path:'update/:id',component:ViewEditUserComponent, data:{breadcrumb:'Update user'} },
    {path:'view/:id',component:ViewEditUserComponent, data:{breadcrumb:'View user'} },

    ]
  }

];
export const usersRoutes = RouterModule.forChild(routes);
