import { NgModule } from '@angular/core';
import { CommonModule } from '@angular/common';
import { CaseDetailComponent } from './case-detail/case-detail.component';
import { casesRoutes } from './cases.routing';
import { provideCrmTextWrap } from '../shared/text-wrap/crm-text-wrap';
import { provideLegacyDeviceDataCleanup } from '../shared/legacy-device-data-cleanup';

// The component is standalone, so it is imported rather than declared.
@NgModule({
  // Long notes and descriptions wrap on every page of the module (crm-text-wrap, crm-text-break).
  providers: [provideCrmTextWrap(), provideLegacyDeviceDataCleanup()],
  imports: [CommonModule, casesRoutes, CaseDetailComponent],
})
export class CasesModule {}
