import { Routes } from '@angular/router';
import { AnalyticsComponent } from './analytics.component';

export const ANALYTICS_ROUTES: Routes = [
  { path: 'analytics', component: AnalyticsComponent, data: { breadcrumb: 'Analytics' } },
];
