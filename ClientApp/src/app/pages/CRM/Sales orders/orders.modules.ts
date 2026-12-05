import { NgModule } from '@angular/core';
import { CommonModule } from '@angular/common';
import { ordersRoutes } from './orders.routing';
import { OrderListComponent } from './order-list/order-list.component';
import { OrderDetailComponent } from './order-detail/order-detail.component';
import { provideCrmTextWrap } from '../shared/text-wrap/crm-text-wrap';
import { provideLegacyDeviceDataCleanup } from '../shared/legacy-device-data-cleanup';

@NgModule({
  // Long notes and descriptions wrap on every page of the module (crm-text-wrap, crm-text-break).
  providers: [provideCrmTextWrap(), provideLegacyDeviceDataCleanup()],
  imports: [CommonModule, ordersRoutes, OrderListComponent, OrderDetailComponent],
})
export class OrdersModule {}