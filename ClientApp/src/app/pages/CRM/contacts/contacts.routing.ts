import { Routes, RouterModule } from '@angular/router';
import { ContactsListComponent } from './contact-list/contact-list.component';
import { ContactDetailComponent } from './contact-detail/contact-detail.component';

export const CONTACTS_ROUTES: Routes = [
  { path: '', component: ContactsListComponent, data: { breadcrumb: 'Contacts' } },
  { path: 'contact-list', component: ContactsListComponent, data: { breadcrumb: 'Contacts' } },
  { path: 'contacts', component: ContactsListComponent, data: { breadcrumb: 'Contacts' } },
  { path: 'contact-detail/:id', component: ContactDetailComponent, data: { breadcrumb: 'Contact' } },
];

// Mounted by the shell at /crm/contacts, via contacts.modules.ts — matches the standalone
// app's own /crm/contacts and /crm/contacts/detail/:id routes (app-routing.module.ts), so
// every existing Contact link works identically whether the CRM runs standalone or federated.
const moduleRoutes: Routes = [
  { path: '', component: ContactsListComponent, data: { breadcrumb: 'Contacts' } },
  { path: 'detail/:id', component: ContactDetailComponent, data: { breadcrumb: 'Contact' } },
];

export const contactsRoutes = RouterModule.forChild(moduleRoutes);
