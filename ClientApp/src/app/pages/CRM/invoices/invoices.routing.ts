import { Routes, RouterModule } from '@angular/router';
import { InvoiceListComponent } from './invoice-list/invoice-list.component';
import { InvoiceDetailComponent } from './invoice-detail/invoice-detail.component';
import { LeadsComponent } from '../leads/leads.component';

// Mounted by the shell at /crm/invoices — see quotes.routing.ts for why that path.
// Inside the CRM layout (leads.component): the tab bar shows here too, with Sales Management lit.
// The layout route has no breadcrumb of its own; it inherits the shell's, which the breadcrumb skips.
const routes: Routes = [
  {
    path: '',
    component: LeadsComponent,
    children: [
      { path: '', component: InvoiceListComponent, data: { breadcrumb: 'Invoices' } },
      { path: ':id', component: InvoiceDetailComponent, data: { breadcrumb: 'Invoice' } },
    ],
  },
];

export const invoicesRoutes = RouterModule.forChild(routes);
