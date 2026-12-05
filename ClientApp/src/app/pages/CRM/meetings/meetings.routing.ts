import { Routes, RouterModule } from '@angular/router';
import { MeetingsComponent } from './meetings.component';
import { ViewEditMeetingsComponent } from './view-edit-meetings/view-edit-meetings.component';


const routes: Routes = [
  {
    path: '',
    children: [
    {      path: '', component: MeetingsComponent,},
    {path:'add',component:ViewEditMeetingsComponent, data:{breadcrumb:'Add Meetings'} },
    {path:'update/:id',component:ViewEditMeetingsComponent, data:{breadcrumb:'Update Meetings'} },
    {path:'view/:id',component:ViewEditMeetingsComponent, data:{breadcrumb:'View Meetings'} },

    ]
  }

];
export const meetingsRoutes = RouterModule.forChild(routes);
