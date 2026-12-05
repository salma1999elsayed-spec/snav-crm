import { NgModule } from '@angular/core';
import { CommonModule } from '@angular/common';
import { invoicesRoutes } from './invoices.routing';
import { InvoiceListComponent } from './invoice-list/invoice-list.component';
import { InvoiceDetailComponent } from './invoice-detail/invoice-detail.component';
import { provideCrmTextWrap } from '../shared/text-wrap/crm-text-wrap';
import { provideLegacyDeviceDataCleanup } from '../shared/legacy-device-data-cleanup';
// Lazy-loaded feature module. The list and detail components are standalone and are
// instantiated by the router config in invoices.routing.ts (RouterModule.forChild),
// so they don't need to be listed in this module's imports.
@NgModule({
  // Long notes and descriptions wrap on every page of the module (crm-text-wrap, crm-text-break).
  providers: [provideCrmTextWrap(), provideLegacyDeviceDataCleanup()],
  imports: [CommonModule, invoicesRoutes, InvoiceListComponent, InvoiceDetailComponent],
})
export class InvoicesModule {}
