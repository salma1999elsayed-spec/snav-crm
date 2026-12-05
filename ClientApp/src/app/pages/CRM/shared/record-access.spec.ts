import { CRM_PERMISSIONS, PermissionService } from '../permission/permission.service';
import { loadRecordAccess, noPermissionHint } from './record-access';
import { CRM_PAGE_SIZE_OPTIONS, ListPaging } from './list-paging';

describe('record access', () => {
  it('reads the entity\'s Update and Delete keys', async () => {
    const granted = new Set([CRM_PERMISSIONS.LEADS.UPDATE]);
    const permissions = { hasPermission: async (key: string) => granted.has(key) } as unknown as PermissionService;
    expect(await loadRecordAccess(permissions, CRM_PERMISSIONS.LEADS)).toEqual({ canUpdate: true, canDelete: false });
  });

  it('treats an unanswered check as no permission', async () => {
    const permissions = { hasPermission: async () => undefined } as unknown as PermissionService;
    expect(await loadRecordAccess(permissions, CRM_PERMISSIONS.ACCOUNTS)).toEqual({ canUpdate: false, canDelete: false });
  });

  it('says why an item is closed', () => {
    expect(noPermissionHint('delete', 'contacts')).toBe('You do not have permission to delete contacts.');
  });
});

describe('page sizes', () => {
  it('offers 10, 25 and 50 rows on every table', () => {
    expect(CRM_PAGE_SIZE_OPTIONS.map(o => o.value)).toEqual([10, 25, 50]);
    expect(new ListPaging(() => []).pageSizeOptions).toBe(CRM_PAGE_SIZE_OPTIONS);
  });
});
