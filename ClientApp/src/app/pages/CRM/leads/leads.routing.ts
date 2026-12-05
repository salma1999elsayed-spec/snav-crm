import { Routes, RouterModule } from '@angular/router';
import { LeadsComponent } from './leads.component';
import { ViewEditLeadsComponent } from './view-edit-leads/view-edit-leads.component';
import { LeadDetailComponent } from './lead-detail/lead-detail.component';
import { LeadsListComponent } from './leads-list/lead-list.component'
import { CrmHomeComponent } from './home/home.component';
import { ServiceComponent } from './service/service.component';
import { KnowledgeComponent } from './knowlegde/knowlegde.component';
import { ContractListComponent } from '../contracts/contract-list/contract-list.component';
import { ContractDetailComponent } from '../contracts/contract-detail/contract-detail.component';
import { contractBreadcrumbResolver } from '../contracts/contract-access';
import { QueueAdminComponent } from '../queues/queue-admin/queue-admin.component';
import { ACCOUNTS_ROUTES } from '../accounts/accounts.routing';
import { CONTACTS_ROUTES } from '../contacts/contacts.routing';
import { OPPORTUNITIES_ROUTES } from '../opportunities/opportunities.routing';
import { CAMPAIGNS_ROUTES } from '../campaigns/campaigns.routing';
import { ANALYTICS_ROUTES } from '../analytics/analytics.routing';
import { CALENDAR_ROUTES } from '../calendar/calendar.routing';
import { CaseDetailComponent } from '../cases/case-detail/case-detail.component';
import { caseBreadcrumbResolver } from '../cases/case-routes';

const routes: Routes = [
  {
    path: '',
    component: LeadsComponent,
    children: [
      { path: '', component: LeadsListComponent, data: { breadcrumb: 'Leads' } },
      { path: 'list', component: LeadsListComponent, data: { breadcrumb: 'Leads' } },
      ...ACCOUNTS_ROUTES,
      ...CONTACTS_ROUTES,
      ...OPPORTUNITIES_ROUTES,
      ...CAMPAIGNS_ROUTES,
      ...ANALYTICS_ROUTES,
      ...CALENDAR_ROUTES,
      // Service: CRM / Services / Cases, and a case at service/cases/:id (the shell mounts no /crm/cases).
      // Each page here names itself in the breadcrumb: the shell's leads route has no label.
      {
        path: 'service',
        data: { breadcrumb: 'Services' },
        children: [
          { path: '', component: ServiceComponent, data: { breadcrumb: 'Cases' } },
          {
            path: 'cases',
            data: { breadcrumb: 'Cases' },
            children: [
              { path: '', component: ServiceComponent },
              { path: ':id', component: CaseDetailComponent, resolve: { breadcrumb: caseBreadcrumbResolver } },
            ],
          },
        ],
      },
      { path: 'knowledge', component: KnowledgeComponent, data: { breadcrumb: 'Knowledge' } },
      // Sales Management > Contracts: every account's contracts, and a contract's own page.
      {
        path: 'contracts',
        data: { breadcrumb: 'Contracts' },
        children: [
          { path: '', component: ContractListComponent },
          { path: ':id', component: ContractDetailComponent, resolve: { breadcrumb: contractBreadcrumbResolver } },
        ],
      },
      { path: 'queues', component: QueueAdminComponent, data: { breadcrumb: 'Queues' } },
      { path: 'home', component: CrmHomeComponent, data: { breadcrumb: 'Home' } },
      // A demo page with hard-coded leads that saved nothing; the real list is where it leads now.
      { path: 'leads-table', redirectTo: 'list', pathMatch: 'full' },
      { path: 'detail/:id', component: LeadDetailComponent, data: { breadcrumb: 'Lead' } },
      { path: 'view/:id', component: ViewEditLeadsComponent, data: { breadcrumb: 'Lead' } },
      { path: 'add', component: ViewEditLeadsComponent, data: { breadcrumb: 'New Lead' } },
      { path: 'update/:id', component: ViewEditLeadsComponent, data: { breadcrumb: 'Edit Lead' } },
    ]
  },
];

export const LeadsRoutes = RouterModule.forChild(routes);
