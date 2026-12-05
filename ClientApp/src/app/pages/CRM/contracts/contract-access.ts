import { inject } from '@angular/core';
import { ActivatedRouteSnapshot, ResolveFn } from '@angular/router';

import { CRM_PERMISSIONS, PermissionService } from '../permission/permission.service';
import { ContractService } from './contract.service';
import { ActivityAccessService } from '../shared/activity-access.service';

/** What the signed-in user may do with contracts: create, change (terms and status), delete. */
export interface ContractAccess {
  canAdd: boolean;
  canUpdate: boolean;
  canDelete: boolean;
}

/** None until the permissions are in: nothing is offered that would then be withdrawn. */
export const NO_CONTRACT_ACCESS: ContractAccess = { canAdd: false, canUpdate: false, canDelete: false };

/**
 * Whether the signed-in user owns the contract (created it: the Contract Owner column) or is an
 * administrator. The server refuses anyone else's delete, as for a case or an activity.
 */
export function ownsContract(contract: { ownerId?: string } | null | undefined, access: ActivityAccessService): boolean {
  return access.canManage({ createdById: contract?.ownerId });
}

export async function loadContractAccess(permissions: PermissionService): Promise<ContractAccess> {
  const [canAdd, canUpdate, canDelete] = await Promise.all([
    permissions.hasPermission(CRM_PERMISSIONS.CONTRACTS.ADD),
    permissions.hasPermission(CRM_PERMISSIONS.CONTRACTS.UPDATE),
    permissions.hasPermission(CRM_PERMISSIONS.CONTRACTS.DELETE),
  ]);
  return { canAdd: canAdd === true, canUpdate: canUpdate === true, canDelete: canDelete === true };
}

/** Where a contract opens: its own page under the Contracts list. */
export function contractDetailLink(contractId: string): string[] {
  return ['/crm/leads/contracts', contractId];
}

/** A contract's breadcrumb is its number, as on its page header. */
export const contractBreadcrumbResolver: ResolveFn<string> = (route: ActivatedRouteSnapshot) =>
  inject(ContractService).getSnapshot(route.paramMap.get('id') || '')?.contractNumber || 'Contract';
