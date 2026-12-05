import { Routes } from '@angular/router';
import { PortalLayoutComponent } from './portal-layout.component';
import { PortalCaseDetailComponent } from './cases/portal-case-detail.component';
import { PortalCasesComponent } from './cases/portal-cases.component';
import { PortalNewCaseComponent } from './cases/portal-new-case.component';
import { PortalInvoicesComponent } from './invoices/portal-invoices.component';
import { PortalProfileComponent } from './profile/portal-profile.component';

/** /portal/* (portalGuard in app-routing: PortalCustomer tokens only; staff go to /crm, signed out to sign in). */
export const PORTAL_ROUTES: Routes = [
    {
        path: '',
        component: PortalLayoutComponent,
        children: [
            { path: '', redirectTo: 'cases', pathMatch: 'full' },
            { path: 'cases', component: PortalCasesComponent, title: 'My cases' },
            { path: 'cases/new', component: PortalNewCaseComponent, title: 'New support request' },
            { path: 'cases/:id', component: PortalCaseDetailComponent, title: 'Case' },
            { path: 'invoices', component: PortalInvoicesComponent, title: 'My invoices' },
            { path: 'profile', component: PortalProfileComponent, title: 'My profile' },
            { path: '**', redirectTo: 'cases' },
        ],
    },
];
