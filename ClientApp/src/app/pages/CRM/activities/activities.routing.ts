import { Routes, RouterModule } from '@angular/router';
import { ActivitiesComponent } from './activities.component';
import { ViewEditActivitiesComponent } from './view-edit-activities/view-edit-activities.component';
import { AddActivitiesComponent } from './add-activities/add-activities.component';
import { TaskDetailComponent } from './task-detail/task-detail.component';
import { taskBreadcrumbResolver } from './task-detail/task-breadcrumb.resolver';

const routes: Routes = [
  {
    path: '',
    children: [
    {      path: '', component: ActivitiesComponent,},
    {path:'add',component:ViewEditActivitiesComponent, data:{breadcrumb:'Add Activities'} },
    {path:'update/:id',component:ViewEditActivitiesComponent, data:{breadcrumb:'Update Activities'} },
    {path:'view/:id',component:ViewEditActivitiesComponent, data:{breadcrumb:'View Activities'} },
    {path:'detail/:id',component:ViewEditActivitiesComponent, data:{breadcrumb:'Activity Details'} },
    {path:'addTask/:id',component:AddActivitiesComponent, data:{breadcrumb:'Add Task'} },
    // Call Details or Task Details, by what the record is.
    {path:'tasks/:id',component:TaskDetailComponent, data:{breadcrumb:'Activity Details'}, resolve:{breadcrumb:taskBreadcrumbResolver} },

    ]
  }

];
export const ActivitiesRoutes = RouterModule.forChild(routes);
