import { NgModule } from '@angular/core';
import { CommonModule } from '@angular/common';
import { FormsModule } from '@angular/forms';
import { RouterModule, Routes } from '@angular/router';
import { ButtonModule } from 'primeng/button';
import { DropdownModule } from 'primeng/dropdown';
import { InputNumberModule } from 'primeng/inputnumber';
import { InputSwitchModule } from 'primeng/inputswitch';
import { InputTextModule } from 'primeng/inputtext';
import { MultiSelectModule } from 'primeng/multiselect';
import { ToastModule } from 'primeng/toast';
import { SettingsComponent } from './settings.component';
import { provideCrmTextWrap } from '../shared/text-wrap/crm-text-wrap';
import { provideLegacyDeviceDataCleanup } from '../shared/legacy-device-data-cleanup';
import { adminGuard } from '../../../core/guard/auth.guard';

/** /crm/settings and its admin pages. */
export const SETTINGS_ROUTES: Routes = [
  { path: '', component: SettingsComponent },
  {
    // The workspace's audit log: CRM.Admin only (the API enforces it as well).
    path: 'audit-log',
    canActivate: [adminGuard],
    loadComponent: () => import('./audit-log/audit-log.component').then(m => m.AuditLogComponent),
    data: { breadcrumb: 'Audit log' },
  },
  {
    // The custom fields of leads, contacts, accounts and opportunities: CRM.Admin only (the API enforces it as well).
    path: 'custom-fields',
    canActivate: [adminGuard],
    loadComponent: () => import('./custom-fields/custom-fields.component').then(m => m.CustomFieldsComponent),
    data: { breadcrumb: 'Custom fields' },
  },
  {
    // The channel accounts conversations come in on: CRM.Admin only (the API enforces it as well).
    path: 'channels',
    canActivate: [adminGuard],
    loadComponent: () => import('./channels/channels.component').then(m => m.ChannelsComponent),
    data: { breadcrumb: 'Channels' },
  },
  {
    // Workflow automation rules and their recent runs: admins change them, managers read them. No adminGuard: the API
    // decides (403 for others), so a manager can open the page too.
    path: 'workflows',
    loadComponent: () => import('./workflows/workflows.component').then(m => m.WorkflowsComponent),
    data: { breadcrumb: 'Workflows' },
  },
];

/** CRM Settings (the module parameters), exposed to the shell as ./SettingsModule. */
@NgModule({
  // Long notes and descriptions wrap on every page of the module (crm-text-wrap, crm-text-break).
  providers: [provideCrmTextWrap(), provideLegacyDeviceDataCleanup()],
  declarations: [SettingsComponent],
  imports: [
    CommonModule, FormsModule, ButtonModule, DropdownModule, InputNumberModule, InputSwitchModule, InputTextModule, MultiSelectModule,
    ToastModule,
    RouterModule.forChild(SETTINGS_ROUTES),
  ],
})
export class SettingsModule { }
