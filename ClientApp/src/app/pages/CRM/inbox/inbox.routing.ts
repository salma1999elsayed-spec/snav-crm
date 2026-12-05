import { Routes, RouterModule } from '@angular/router';
import { InboxComponent } from './inbox.component';

const routes: Routes = [
  {
    path: '',
    children: [
    {      path: '', component: InboxComponent,},
    ]
  }

];

export const InboxRoutes = RouterModule.forChild(routes);
