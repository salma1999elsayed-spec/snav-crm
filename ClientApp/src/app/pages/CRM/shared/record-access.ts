import { PermissionService } from '../permission/permission.service';

/** What the signed-in user may do to a list's records, from their permission keys. */
export interface RecordAccess {
  canUpdate: boolean;
  canDelete: boolean;
}

/** Until the keys are read, Edit and Delete stay closed rather than offered and then refused. */
export const NO_RECORD_ACCESS: RecordAccess = { canUpdate: false, canDelete: false };

/** Reads an entity's Update and Delete keys (CRM_PERMISSIONS.<ENTITY>). */
export async function loadRecordAccess(permissions: PermissionService, keys: { UPDATE: string; DELETE: string }): Promise<RecordAccess> {
  const [canUpdate, canDelete] = await Promise.all([
    permissions.hasPermission(keys.UPDATE),
    permissions.hasPermission(keys.DELETE),
  ]);
  return { canUpdate: canUpdate === true, canDelete: canDelete === true };
}

/** The reason shown on a closed Edit or Delete item. */
export function noPermissionHint(action: 'edit' | 'delete', records: string): string {
  return `You do not have permission to ${action} ${records}.`;
}
