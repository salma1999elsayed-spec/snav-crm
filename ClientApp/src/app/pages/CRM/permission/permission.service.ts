import { Injectable, Injector } from '@angular/core';
import { Observable, catchError, map, of } from 'rxjs';
import { ADMIN_ROLE, AuthSessionStore } from '../../../core/auth/auth-session.store';
import { authMode } from '../../../core/interceptor/auth.utils';
import { AuthService } from '../../../core/service/auth.service';

/**
 * What the signed-in user may do in the CRM screens. The MyCRM API has no per-feature permission keys: every
 * staff user may use the CRM, and the API itself limits which records they see and change (record visibility,
 * admin-only endpoints). So every key (CRM_PERMISSIONS) is granted to staff and to nobody else; signed out, only
 * in backend-auto-sign-in mode, where the API serves the request as its dev user.
 */
@Injectable({
  providedIn: 'root'
})
export class PermissionService {

  constructor(private readonly session: AuthSessionStore, private readonly injector: Injector) {
  }

  /** Whether the signed-in user holds the permission (kept a Promise for the existing callers). */
  hasPermission(requiredPermission: string): Promise<boolean | undefined> {
    return Promise.resolve(this.isGranted(requiredPermission));
  }

  isGranted(_requiredPermission: string): boolean {
    const session = this.session.session;
    if (session) {
      return session.userType === 'InternalStaff';
    }
    return authMode() === 'backend-auto-sign-in';
  }

  /**
   * A workspace admin: signed-in staff with role CRM.Admin, as adminGuard and the API's Admin policy require. For
   * showing admin-only links; signed out it is false, also with auto sign-in (the dev user has no admin role).
   */
  isAdmin(): boolean {
    const session = this.session.session;
    return !!session && session.userType === 'InternalStaff' && session.roles.includes(ADMIN_ROLE);
  }

  /**
   * isAdmin(), also for the API's dev user: signed out in backend-auto-sign-in mode, the roles come from
   * GET /api/auth/me (DevAuth__AutoSignInUser=admin is a workspace admin). False when that cannot be read.
   */
  admin$(): Observable<boolean> {
    if (this.session.session || authMode() !== 'backend-auto-sign-in') {
      return of(this.isAdmin());
    }
    return this.injector.get(AuthService).profile().pipe(
      map(user => user.userType === 'InternalStaff' && (user.roles ?? []).includes(ADMIN_ROLE)),
      catchError(() => of(false)),
    );
  }
}


 export const CRM_PERMISSIONS = {
  ACCOUNTS: {
    ADD: 'CRM.Accounts.Add',
    DELETE: 'CRM.Accounts.Delete',
    GET: 'CRM.Accounts.Get',
    UPDATE: 'CRM.Accounts.Update'
  },
  ACCOUNT_TYPES: {
    ADD: 'CRM.AccountTypes.Add',
    DELETE: 'CRM.AccountTypes.Delete',
    GET: 'CRM.AccountTypes.Get',
    UPDATE: 'CRM.AccountTypes.Update'
  },
  ACTIVITY_EMPLOYEE_ATTENDEES: {
    ADD: 'CRM.ActivityEmployeeAttendees.Add',
    DELETE: 'CRM.ActivityEmployeeAttendees.Delete',
    GET: 'CRM.ActivityEmployeeAttendees.Get',
    UPDATE: 'CRM.ActivityEmployeeAttendees.Update'
  },
  ACTIVITY_PRIORITIES: {
    ADD: 'CRM.ActivityPrioritys.Add',
    DELETE: 'CRM.ActivityPrioritys.Delete',
    GET: 'CRM.ActivityPrioritys.Get',
    UPDATE: 'CRM.ActivityPrioritys.Update'
  },
  ACTIVITIES: {
    ADD: 'CRM.Activitys.Add',
    DELETE: 'CRM.Activitys.Delete',
    GET: 'CRM.Activitys.Get',
    UPDATE: 'CRM.Activitys.Update'
  },
  ACTIVITY_STATES: {
    ADD: 'CRM.ActivityStates.Add',
    DELETE: 'CRM.ActivityStates.Delete',
    GET: 'CRM.ActivityStates.Get',
    UPDATE: 'CRM.ActivityStates.Update'
  },
  ACTIVITY_TYPES: {
    ADD: 'CRM.ActivityTypes.Add',
    DELETE: 'CRM.ActivityTypes.Delete',
    GET: 'CRM.ActivityTypes.Get',
    UPDATE: 'CRM.ActivityTypes.Update'
  },
  // Sales Management (contracts, quotes, orders, invoices): named as the gateway names their routes.
  CONTRACTS: {
    ADD: 'CRM.Contracts.Add',
    DELETE: 'CRM.Contracts.Delete',
    GET: 'CRM.Contracts.Get',
    UPDATE: 'CRM.Contracts.Update'
  },
  QUOTES: {
    ADD: 'CRM.Quotes.Add',
    DELETE: 'CRM.Quotes.Delete',
    GET: 'CRM.Quotes.Get',
    UPDATE: 'CRM.Quotes.Update'
  },
  ORDERS: {
    ADD: 'CRM.Orders.Add',
    DELETE: 'CRM.Orders.Delete',
    GET: 'CRM.Orders.Get',
    UPDATE: 'CRM.Orders.Update'
  },
  INVOICES: {
    ADD: 'CRM.Invoices.Add',
    DELETE: 'CRM.Invoices.Delete',
    GET: 'CRM.Invoices.Get',
    UPDATE: 'CRM.Invoices.Update'
  },
  // Cases: named as the gateway names the route (CRMCases). Not checked by any page yet.
  CASES: {
    ADD: 'CRM.Cases.Add',
    DELETE: 'CRM.Cases.Delete',
    GET: 'CRM.Cases.Get',
    UPDATE: 'CRM.Cases.Update'
  },
  CONTACTS: {
    ADD: 'CRM.Contacts.Add',
    DELETE: 'CRM.Contacts.Delete',
    GET: 'CRM.Contacts.Get',
    UPDATE: 'CRM.Contacts.Update'
  },
  DASHBOARD: {
    ADD: 'CRM.Dashboard.Add',
    DELETE: 'CRM.Dashboard.Delete',
    GET: 'CRM.Dashboard.Get',
    GET_DASHBOARD: 'CRM.Dashboard.GetDashboard',
    UPDATE: 'CRM.Dashboard.Update'
  },
  DEPARTMENT: {
    ADD: 'CRM.Department.Add',
    DELETE: 'CRM.Department.Delete',
    GET: 'CRM.Department.Get',
    UPDATE: 'CRM.Department.Update'
  },
  LEADS: {
    ADD: 'CRM.Leads.Add',
    CHANGE_LEAD_STATE: 'CRM.Leads.ChangeLeadState',
    CONVERT_LEAD_TO_OPPORTUNITY: 'CRM.Leads.ConvLeadToOpport',
    DELETE: 'CRM.Leads.Delete',
    GET: 'CRM.Leads.Get',
    UPDATE: 'CRM.Leads.Update'
  },
  LEAD_SOURCES: {
    ADD: 'CRM.LeadSources.Add',
    DELETE: 'CRM.LeadSources.Delete',
    GET: 'CRM.LeadSources.Get',
    UPDATE: 'CRM.LeadSources.Update'
  },
  LEAD_STATES: {
    ADD: 'CRM.LeadStates.Add',
    DELETE: 'CRM.LeadStates.Delete',
    GET: 'CRM.LeadStates.Get',
    UPDATE: 'CRM.LeadStates.Update'
  },
  LEAD_TYPES: {
    ADD: 'CRM.LeadTypes.Add',
    DELETE: 'CRM.LeadTypes.Delete',
    GET: 'CRM.LeadTypes.Get',
    UPDATE: 'CRM.LeadTypes.Update'
  },
  MAILS: {
    ACCEPT_MAIL: 'CRM.Mails.AcceptMail',
    ADD: 'CRM.Mails.Add',
    DELETE: 'CRM.Mails.Delete',
    GET: 'CRM.Mails.Get',
    UPDATE: 'CRM.Mails.Update'
  },
  MEETINGS: {
    ADD: 'CRM.Meetings.Add',
    DELETE: 'CRM.Meetings.Delete',
    GET: 'CRM.Meetings.Get',
    UPDATE: 'CRM.Meetings.Update'
  },
  MODULE_PARAMETER: {
    ADD: 'CRM.ModuleParameter.Add',
    DELETE: 'CRM.ModuleParameter.Delete',
    GET: 'CRM.ModuleParameter.Get',
    UPDATE: 'CRM.ModuleParameter.Update'
  },
  OPPORTUNITIES: {
    ADD: 'CRM.Opportunitys.Add',
    CHANGE_OPPORTUNITY_STATE: 'CRM.Opportunitys.ChangeOpportunityState',
    DELETE: 'CRM.Opportunitys.Delete',
    GET: 'CRM.Opportunitys.Get',
    UPDATE: 'CRM.Opportunitys.Update'
  },
  OPPORTUNITY_STAGES: {
    ADD: 'CRM.OpportunityStages.Add',
    DELETE: 'CRM.OpportunityStages.Delete',
    GET: 'CRM.OpportunityStages.Get',
    UPDATE: 'CRM.OpportunityStages.Update'
  },
  OPPORTUNITY_STATE: {
    ADD: 'CRM.OpportunityState.Add',
    DELETE: 'CRM.OpportunityState.Delete',
    GET: 'CRM.OpportunityState.Get',
    UPDATE: 'CRM.OpportunityState.Update'
  },
  OPPORTUNITY_TYPES: {
    ADD: 'CRM.OpportunityTypes.Add',
    DELETE: 'CRM.OpportunityTypes.Delete',
    GET: 'CRM.OpportunityTypes.Get',
    UPDATE: 'CRM.OpportunityTypes.Update'
  },
  SECTORS: {
    ADD: 'CRM.Sectors.Add',
    DELETE: 'CRM.Sectors.Delete',
    GET: 'CRM.Sectors.Get',
    UPDATE: 'CRM.Sectors.Update'
  },
  SEND_EMAILS: {
    ADD: 'CRM.SendEmailss.Add',
    DELETE: 'CRM.SendEmailss.Delete',
    GET: 'CRM.SendEmailss.Get',
    UPDATE: 'CRM.SendEmailss.Update'
  },
  TASK_PRIORITIES: {
    ADD: 'CRM.TaskPrioritys.Add',
    DELETE: 'CRM.TaskPrioritys.Delete',
    GET: 'CRM.TaskPrioritys.Get',
    UPDATE: 'CRM.TaskPrioritys.Update'
  },
  TASKS: {
    ADD: 'CRM.Tasks.Add',
    DELETE: 'CRM.Tasks.Delete',
    GET: 'CRM.Tasks.Get',
    UPDATE: 'CRM.Tasks.Update'
  },
  USER_MANAGEMENT: {
    ADD: 'CRM.UserManagement.Add',
    DELETE: 'CRM.UserManagement.Delete',
    DELETE_ALL_FOR_DEV: 'CRM.UserManagement.DeleteAllUsersAndDepartmentForDevProposeAsync',
    GET: 'CRM.UserManagement.Get',
    SYNC_USERS: 'CRM.UserManagement.SyncUserWithEmpAsync',
    UPDATE: 'CRM.UserManagement.Update'
  }
};


    