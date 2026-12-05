import { NgModule } from '@angular/core';
import { RouterModule, Routes } from '@angular/router';
import { MeetingRoomComponent } from './pages/CRM/meeting-room/meeting-room.component';
import { portalGuard, staffGuard } from './core/guard/auth.guard';

const routes: Routes = [
  { path: '', redirectTo: 'crm', pathMatch: 'full' },
  // Sign-in, sign-up and the e-mail link pages (pages/auth/auth.routes.ts), without the app's header and sidebar.
  {
    path: 'auth',
    loadChildren: () => import('./pages/auth/auth.routes').then(m => m.AUTH_ROUTES),
  },
  // The customer portal (pages/portal/portal.routes.ts): portal customers only, in its own frame.
  {
    path: 'portal',
    canActivate: [portalGuard],
    canActivateChild: [portalGuard],
    loadChildren: () => import('./pages/portal/portal.routes').then(m => m.PORTAL_ROUTES),
  },
  {
    path: 'crm',
    // Every CRM page is for staff (signed out: sign in; a portal customer: the portal).
    canActivateChild: [staffGuard],
    children: [
      { path: '', redirectTo: 'leads', pathMatch: 'full' },
      { path: 'login', redirectTo: '/auth/login', pathMatch: 'full' },
      {
        path: 'dashboard',
        loadChildren: () => import('./pages/CRM/dashboard/dashboard.module').then(m => m.DashboardModule),
        data: { breadcrumb: 'Dashboard' }
      },
      {
        path: 'users',
        loadChildren: () => import('./pages/CRM/users/users.module').then(m => m.UsersModule),
        data: { breadcrumb: 'Users' }
      },
      {
        path: 'departments',
        loadChildren: () => import('./pages/CRM/department/department.module').then(m => m.DepartmentModule),
        data: { breadcrumb: 'Departments' }
      },
      {
        path: 'settings',
        loadChildren: () => import('./pages/CRM/settings/settings.module').then(m => m.SettingsModule),
        data: { breadcrumb: 'Settings' }
      },
      {
        path: 'leads',
        loadChildren: () => import('./pages/CRM/leads/leads.modules').then(m => m.LeadsModule)
      },
      { path: 'accounts', redirectTo: 'leads/accounts', pathMatch: 'full' },
      { path: 'account-detail/:id', redirectTo: 'leads/account-detail/:id', pathMatch: 'full' },
      { path: 'contacts', redirectTo: 'leads/contact-list', pathMatch: 'full' },
      { path: 'opportunities', redirectTo: 'leads/opportunities-list', pathMatch: 'full' },
      { path: 'price-books', redirectTo: 'leads/price-books', pathMatch: 'full' },
      { path: 'price-books/:id', redirectTo: 'leads/price-books', pathMatch: 'full' },
      {
        path: 'inbox',
        loadChildren: () => import('./pages/CRM/inbox/inbox.modules').then(m => m.InboxModule),
        data: { breadcrumb: 'Inbox' }
      },
      {
        // The Executive Command Center (ExecutiveSummary/v1): managers and admins; the API decides, the page says so.
        path: 'command-center',
        loadComponent: () => import('./pages/CRM/command-center/command-center.component').then(m => m.CommandCenterComponent),
        data: { breadcrumb: 'Command Center' }
      },
      {
        // The omnichannel inbox (customer conversations on the workspace's channels); /crm/inbox is another page.
        path: 'conversations',
        loadComponent: () => import('./pages/CRM/conversations/conversations.component').then(m => m.ConversationsComponent),
        data: { breadcrumb: 'Conversations' }
      },
      {
        path: 'activities',
        loadChildren: () => import('./pages/CRM/activities/activities.modules').then(m => m.ActivitiesModule),
        data: { breadcrumb: 'Activities' }
      },
      {
        path: 'meetings',
        loadChildren: () => import('./pages/CRM/meetings/meetings.modules').then(m => m.MeetingsModule),
        data: { breadcrumb: 'Meetings' }
      },
      { path: 'meeting-room', component: MeetingRoomComponent },
      // Products live in the CRM tab bar (PRODUCTS_URL), as in the shell.
      { path: 'products', redirectTo: 'leads/products', pathMatch: 'full' },
      { path: 'products/categories', redirectTo: 'leads/products/categories', pathMatch: 'full' },
      { path: 'products/:id', redirectTo: 'leads/products/:id', pathMatch: 'full' },
      {
        path: 'quotes',
        loadComponent: () => import('./pages/CRM/quotes/quote-list/quote-list.component').then(m => m.QuoteListComponent),
        data: { breadcrumb: 'Quotes' }
      },
      {
        path: 'quotes/:id',
        loadComponent: () => import('./pages/CRM/quotes/quote-detail/quote-detail.component').then(m => m.QuoteDetailComponent),
        data: { breadcrumb: 'Quote' }
      },
      {
        path: 'orders',
        loadComponent: () => import('./pages/CRM/Sales orders/order-list/order-list.component')
          .then(m => m.OrderListComponent),
        data: { breadcrumb: 'Sales Orders' }
      },
      {
        path: 'orders/:id',
        loadComponent: () => import('./pages/CRM/Sales orders/order-detail/order-detail.component')
          .then(m => m.OrderDetailComponent),
        data: { breadcrumb: 'Sales Order' }
      },
      {
        path: 'invoices',
        loadComponent: () => import('./pages/CRM/invoices/invoice-list/invoice-list.component').then(m => m.InvoiceListComponent),
        data: { breadcrumb: 'Invoices' }
      },
      {
        path: 'invoices/:id',
        loadComponent: () => import('./pages/CRM/invoices/invoice-detail/invoice-detail.component').then(m => m.InvoiceDetailComponent),
        data: { breadcrumb: 'Invoice' }
      },
      { path: 'product-leads', redirectTo: 'leads/products', pathMatch: 'full' },
      { path: 'price', redirectTo: 'leads/price-books', pathMatch: 'full' },
      { path: 'calendar', redirectTo: 'leads/calendar', pathMatch: 'full' },
      { path: 'analytics', redirectTo: 'leads/analytics', pathMatch: 'full' },
      { path: 'campaigns', redirectTo: 'leads/campaigns', pathMatch: 'full' },
      { path: 'service', redirectTo: 'leads/service', pathMatch: 'full' },
      { path: 'your-account', redirectTo: 'leads/your-account', pathMatch: 'full' },
    ]
  }
];

@NgModule({
  imports: [RouterModule.forRoot(routes)],
  exports: [RouterModule]
})
export class AppRoutingModule { }
