import { Routes } from '@angular/router';
import { AccountsListComponent } from './account-list/account-list.component';
import { AccountDetailComponent } from './account-detail/account-detail.component';
import { YourAccountComponent } from './your-account/your-account.component';

export const ACCOUNTS_ROUTES: Routes = [
  { path: '', component: AccountsListComponent, data: { breadcrumb: 'Accounts' } },
  { path: 'accounts', component: AccountsListComponent, data: { breadcrumb: 'Accounts' } },
  { path: 'account-detail/:id', component: AccountDetailComponent, data: { breadcrumb: 'Account' } },
  { path: 'your-account', component: YourAccountComponent, data: { breadcrumb: 'Your Account' } },
];
