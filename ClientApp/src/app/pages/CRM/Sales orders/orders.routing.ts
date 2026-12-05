import { Routes, RouterModule } from '@angular/router';
import { OrderListComponent } from './order-list/order-list.component';
import { OrderDetailComponent } from './order-detail/order-detail.component';
import { LeadsComponent } from '../leads/leads.component';

// Mounted by the shell at /crm/orders — see quotes.routing.ts for why that path.
// Inside the CRM layout (leads.component): the tab bar shows here too, with Sales Management lit.
// The layout route has no breadcrumb of its own; it inherits the shell's, which the breadcrumb skips.
const routes: Routes = [
  {
    path: '',
    component: LeadsComponent,
    children: [
      { path: '', component: OrderListComponent, data: { breadcrumb: 'Orders' } },
      { path: ':id', component: OrderDetailComponent, data: { breadcrumb: 'Order' } },
    ],
  },
];

export const ordersRoutes = RouterModule.forChild(routes);
