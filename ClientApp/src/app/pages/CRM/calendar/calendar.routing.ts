import { Routes } from '@angular/router';
import { CalendarComponent } from './calendar.component';

export const CALENDAR_ROUTES: Routes = [
  { path: 'calendar', component: CalendarComponent, data: { breadcrumb: 'Calendar' } },
];
