import { Routes, RouterModule } from '@angular/router';
import { QuoteListComponent } from './quote-list/quote-list.component';
import { QuoteDetailComponent } from './quote-detail/quote-detail.component';
import { LeadsComponent } from '../leads/leads.component';

// Mounted by the shell at /crm/quotes, which is the path the list already navigates to
// (quote-list.component.ts: router.navigate(['/crm/quotes', id])) and the one the shell's
// menu and search entries point at — those links predate these routes existing.
// Inside the CRM layout (leads.component): the tab bar shows here too, with Sales Management lit.
// The layout route has no breadcrumb of its own; it inherits the shell's, which the breadcrumb skips.
const routes: Routes = [
  {
    path: '',
    component: LeadsComponent,
    children: [
      { path: '', component: QuoteListComponent, data: { breadcrumb: 'Quotes' } },
      { path: ':id', component: QuoteDetailComponent, data: { breadcrumb: 'Quote' } },
    ],
  },
];

export const quotesRoutes = RouterModule.forChild(routes);
