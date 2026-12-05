import { ActivatedRouteSnapshot, ResolveFn } from '@angular/router';

import { caseNumberOf } from './case-api.service';

/**
 * Where a case opens: under the Service page, inside LeadsModule (/crm/leads/service/cases/:id).
 * The shell mounts no CasesModule, so the old /crm/cases/:id links led nowhere on staging.
 */
export function caseDetailLink(caseId: string): string[] {
  return ['/crm/leads/service/cases', caseId];
}

/** A case's breadcrumb is its number, as on its page header: worked out from its id, so nothing is read for it. */
export const caseBreadcrumbResolver: ResolveFn<string> = (route: ActivatedRouteSnapshot) => {
  const id = route.paramMap.get('id');
  return id ? caseNumberOf(id) : 'Case';
};
