import { NgModule } from '@angular/core';
import { CommonModule } from '@angular/common';
import { quotesRoutes } from './quotes.routing';
import { QuoteListComponent } from './quote-list/quote-list.component';
import { QuoteDetailComponent } from './quote-detail/quote-detail.component';
import { provideCrmTextWrap } from '../shared/text-wrap/crm-text-wrap';
import { provideLegacyDeviceDataCleanup } from '../shared/legacy-device-data-cleanup';

// Lazy-loaded feature module. The list and detail components are standalone and are
// instantiated by the router config in quotes.routing.ts (RouterModule.forChild),
// so they don't need to be listed in this module's imports.
@NgModule({
  // Long notes and descriptions wrap on every page of the module (crm-text-wrap, crm-text-break).
  providers: [provideCrmTextWrap(), provideLegacyDeviceDataCleanup()],
  imports: [CommonModule, quotesRoutes, QuoteListComponent, QuoteDetailComponent],
})
export class QuotesModule {}