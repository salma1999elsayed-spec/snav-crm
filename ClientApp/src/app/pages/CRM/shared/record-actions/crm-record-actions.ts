import { MenuItem } from 'primeng/api';
import { noPermissionHint } from '../record-access';

/**
 * The record actions every CRM table and record page offers, in one order:
 * Edit, Change Owner, Change Status, then the module's own actions (Convert, Clone, Escalate...) after a
 * separator, then Delete in red, alone after another separator, so it is never clicked on the way to another
 * action. A row's ⋯ menu opens with View Details.
 */
export interface RecordAction {
  run: () => void;
  /** False: shown but closed (no permission, or the record does not allow it). */
  allowed?: boolean;
  /** Why it is closed; for a missing permission, noPermissionHint() is used when left out. */
  hint?: string;
  /** The label, where a module names it differently (Change Stage for an opportunity). */
  label?: string;
}

export interface RecordActionsSpec {
  /** "contacts", "opportunities"...: names the records in a no-permission hint. */
  records: string;
  view?: () => void;
  edit?: RecordAction;
  changeOwner?: RecordAction;
  /** Left out where a module's records have no status. */
  changeStatus?: RecordAction;
  delete?: RecordAction;
  /** The module's own actions, after the standard ones. */
  more?: MenuItem[];
  /** The style class that colours Delete red in this page's menu (its menus are styled per page). */
  dangerClass?: string;
}

/** The standard order, for a list's toolbar and a record page's actions alike. */
export const STANDARD_RECORD_ACTIONS = ['Edit', 'Change Owner', 'Change Status', 'Delete'] as const;

function item(action: RecordAction, label: string, icon: string, records: string, hintAction: 'edit' | 'delete', dangerClass?: string): MenuItem {
  const allowed = action.allowed !== false;
  return {
    label: action.label ?? label, icon, disabled: !allowed,
    title: allowed ? undefined : action.hint ?? noPermissionHint(hintAction, records),
    styleClass: dangerClass,
    command: () => { if (allowed) { action.run(); } },
  };
}

/**
 * A row's ⋯ menu and a record page's ▾: View Details, Edit, Change Owner, Change Status, — the module's own,
 * — Delete. A separator only follows something, so a menu with Delete alone has none.
 */
export function crmRowMenu(spec: RecordActionsSpec): MenuItem[] {
  const items: MenuItem[] = [];
  if (spec.view) { items.push({ label: 'View Details', icon: 'pi pi-eye', command: spec.view }); }
  if (spec.edit) { items.push(item(spec.edit, 'Edit', 'pi pi-pencil', spec.records, 'edit')); }
  if (spec.changeOwner) { items.push(item(spec.changeOwner, 'Change Owner', 'pi pi-user-edit', spec.records, 'edit')); }
  if (spec.changeStatus) { items.push(item(spec.changeStatus, 'Change Status', 'pi pi-sync', spec.records, 'edit')); }
  if (spec.more?.length) { pushGroup(items, spec.more); }
  if (spec.delete) { pushGroup(items, [item(spec.delete, 'Delete', 'pi pi-trash', spec.records, 'delete', spec.dangerClass ?? 'crm-menu-danger')]); }
  return items;
}

/** Adds a group of items, after a separator when the menu already has some. */
function pushGroup(items: MenuItem[], group: MenuItem[]): void {
  if (items.length) { items.push({ separator: true }); }
  items.push(...group);
}
