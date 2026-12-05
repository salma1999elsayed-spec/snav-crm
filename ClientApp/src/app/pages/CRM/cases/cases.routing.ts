import { Routes, RouterModule } from '@angular/router';
import { CaseDetailComponent } from './case-detail/case-detail.component';

// Mounted by the shell at /crm/cases. Only the detail view exists — cases are listed from
// the Service page and from an account's case rollup, which link straight to one by id.
const routes: Routes = [
  { path: ':id', component: CaseDetailComponent, data: { breadcrumb: 'Case' } },
];

export const casesRoutes = RouterModule.forChild(routes);
