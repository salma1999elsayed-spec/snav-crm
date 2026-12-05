import { Component, OnInit } from '@angular/core';
import { HttpClient } from '@angular/common/http';
import { MessageService } from 'primeng/api';
import { Observable, forkJoin, of } from 'rxjs';
import { catchError, map, switchMap } from 'rxjs/operators';
import { env_param, getUrl } from 'src/environments/environment';
import { unwrapEnvelope, unwrapItems } from '../api/crm-api.contract';
import { extractApiErrorMessage } from '../accounts/accounts.service';
import { isUnavailableEndpoint } from 'src/app/shared/missing-endpoint';
import { LookupSelectOption } from '../crm-lookup.util';
import { CRM_PERMISSIONS, PermissionService } from '../permission/permission.service';

/** How a value is edited: options as a dropdown, a list of choices, a boolean as a switch, a number, or text. */
export type SettingEditor = 'dropdown' | 'multiselect' | 'switch' | 'number' | 'text';

/** A module parameter on the page: the server's row, the value being edited, and how. */
export interface SettingRow {
  param: any;
  editor: SettingEditor;
  options: (LookupSelectOption & { disabled?: boolean })[];
  value: any;
  original: any;
  changed: boolean;
  /** Choices read from the parameter's optionsSource: still being read, or why they could not be. */
  optionsLoading?: boolean;
  optionsError?: string;
  /** The chosen ids the list leaves out: each can be removed, and once removed it cannot be chosen again. */
  unlisted?: string[];
  /** A multi-select's text with nothing chosen, and what a change leads to, where its description does not say. */
  placeholder?: string;
  hint?: string;
}

export interface SettingGroup {
  category: string;
  rows: SettingRow[];
}

/** How a category's card is marked (its icon and colour); a new category falls back to a cog. */
const CATEGORY_LOOK: Record<string, { icon: string; color: string }> = {};

/**
 * Parameters about links to systems outside MyCRM (an ERP, an HR company): MyCRM is standalone, so they are not
 * offered here.
 */
export const EXTERNAL_PARAMETERS: readonly string[] = ['IntegrationMode', 'ErpItemTypes', 'IsLinkedWithSNavCompany'];

const BOOLEAN = ['Boolean', 3];
const NUMERIC = ['Percentage', 'Number', 0, 1];
const STATIC_DROPDOWN = ['StaticDropdown', 1];
const MULTI_SELECT = ['MultiSelect', 2];

/** What a parameter's multi-select says beyond its description, by the parameter's name. */
const MULTI_SELECT_TEXT: Record<string, { placeholder: string; hint: string }> = {};

/**
 * The editor for a parameter: a multi-select when the CRM's definition says so (checked first, as such a parameter is
 * an Enum and may carry options), else its options as a dropdown, else its value type.
 */
export function settingRow(param: any): SettingRow {
  const options = Object.entries(param?.options ?? {}).map(([value, label]) => ({ value, label: String(label) }));
  const editor: SettingEditor = MULTI_SELECT.includes(param?.editor) ? 'multiselect'
    : options.length || STATIC_DROPDOWN.includes(param?.editor) ? 'dropdown'
    : BOOLEAN.includes(param?.valueType) ? 'switch'
    : NUMERIC.includes(param?.valueType) ? 'number'
    : 'text';
  const raw = param?.value ?? '';
  const value = editor === 'multiselect' ? String(raw).split(',').map(v => v.trim()).filter(Boolean)
    : editor === 'switch' ? ['true', '1'].includes(String(raw).trim().toLowerCase())
    : editor === 'number' ? (raw === '' ? null : Number(raw))
    : String(raw);
  const text = editor === 'multiselect' ? MULTI_SELECT_TEXT[param?.name] : undefined;
  return { param, editor, options, value, original: value, changed: false, ...text };
}

/**
 * The text the server keeps for an edited value: "true"/"false" for a switch, as the API validates it, and the
 * choices of a multi-select sorted and comma-joined, so the same choices picked in another order are no change.
 */
export function settingValue(row: SettingRow): string {
  return row.editor === 'multiselect' ? [...(row.value ?? [])].sort().join(',')
    : row.editor === 'switch' ? String(!!row.value) : row.value == null ? '' : String(row.value);
}

/** The route an optionsSource ("GNavWarehouse/ItemTypes/v1") names. getUrl fixes the version at v1, which a list may not be. */
export function optionsSourceUrl(source: string): string {
  const [module, entity, version] = String(source ?? '').split('/');
  return getUrl(entity, module).replace(/v1\/$/, `${version}/`);
}

/** A list another module keeps (outside MyCRM) means nothing here. */
function listedByAnotherModule(param: any): boolean {
  const module = String(param?.optionsSource ?? '').split('/')[0];
  return !!module && module !== env_param.gnav_module;
}

/** "Description (code)", or just one of them when the other is missing or the same (texts may be padded with spaces). */
function choiceLabel(description: unknown, code: unknown): string {
  const d = String(description ?? '').trim();
  const c = String(code ?? '').trim();
  return d && c && d !== c ? `${d} (${c})` : d || c;
}

/** A row of the list's lookup: its text is "code~description", and kv.code the code. */
function listedChoice(row: { id?: unknown; text?: unknown; kv?: { code?: unknown } }): LookupSelectOption {
  const value = String(row?.id ?? '');
  const text = String(row?.text ?? '');
  const cut = text.indexOf('~');
  const label = choiceLabel(cut < 0 ? text : text.slice(cut + 1), row?.kv?.code ?? (cut < 0 ? '' : text.slice(0, cut)));
  return { value, label: label || value };
}

/**
 * A chosen id the lookup does not list (a disabled entry): named from its own row (getallbyids) when it still exists, so
 * it can be told apart and removed.
 */
function unlistedChoice(id: string, row: { code?: unknown; description?: unknown; name?: unknown } | undefined): LookupSelectOption {
  if (!row) { return { value: id, label: 'No longer in the list' }; }
  return { value: id, label: `${choiceLabel(row.description ?? row.name, row.code) || id}, disabled` };
}

/**
 * Disables an unlisted choice while it is not chosen: an entry disabled or gone from the list can be removed, but not
 * picked again, by a click or by Ctrl+A (which takes every choice that is not disabled). Choosing it again means a refused save.
 */
function disableRemovedUnlisted(row: SettingRow): void {
  const unlisted = row.unlisted ?? [];
  if (!unlisted.length) { return; }
  const chosen: string[] = row.value ?? [];
  row.options = row.options.map(o => unlisted.includes(o.value) ? { ...o, disabled: !chosen.includes(o.value) } : o);
}

/**
 * CRM Settings: the module parameters a person sets (ModuleParameters/v1), grouped by category. A hidden parameter
 * (IsHidden) is not listed, nor one about a system outside MyCRM (EXTERNAL_PARAMETERS) or whose choices another module
 * keeps. Saving needs CRM.ModuleParameter.Update.
 */
@Component({
  selector: 'app-crm-settings',
  templateUrl: './settings.component.html',
  styleUrls: ['./settings.component.scss'],
  providers: [MessageService],
})
export class SettingsComponent implements OnInit {
  groups: SettingGroup[] = [];
  loading = true;
  saving = false;
  loadError = '';
  canUpdate = false;
  /** CRM.Admin: the admin pages' links show (their guard and the API check the role again). */
  isAdmin = false;

  constructor(
    private http: HttpClient,
    private messageService: MessageService,
    private permissions: PermissionService,
  ) { }

  ngOnInit(): void {
    this.permissions.hasPermission(CRM_PERMISSIONS.MODULE_PARAMETER.UPDATE).then(granted => this.canUpdate = granted === true);
    // With dev auto sign-in the roles come from /api/auth/me (DevAuth__AutoSignInUser=admin).
    this.permissions.admin$().subscribe(admin => this.isAdmin = admin);
    this.load();
  }

  get changedRows(): SettingRow[] {
    return this.groups.flatMap(g => g.rows).filter(r => r.changed);
  }

  load(): void {
    this.loading = true;
    this.loadError = '';
    this.http.post<unknown>(getUrl('ModuleParameters') + 'all', {}).pipe(
      map(body => unwrapItems<any>(body)),
    ).subscribe({
      next: params => {
        const byCategory = new Map<string, SettingRow[]>();
        params.filter(p => !p?.isHidden && !EXTERNAL_PARAMETERS.includes(p?.name) && !listedByAnotherModule(p)).forEach(p => {
          const category = p.category || 'General';
          byCategory.set(category, [...(byCategory.get(category) ?? []), settingRow(p)]);
        });
        this.groups = [...byCategory.entries()].map(([category, rows]) => ({ category, rows }));
        this.loading = false;
        this.groups.flatMap(g => g.rows).filter(r => r.editor === 'multiselect').forEach(r => this.loadOptions(r));
      },
      error: err => {
        this.loading = false;
        // A server without module parameters (the standalone backend) has nothing to set: the calm empty card, not an
        // error; the Administration links still show.
        if (isUnavailableEndpoint(err)) { this.groups = []; return; }
        this.loadError = extractApiErrorMessage(err, 'The settings could not be read.');
      },
    });
  }

  /**
   * Reads a multi-select's choices from its optionsSource (lookup/all). A chosen id the list does not have gets a
   * choice of its own, so it shows and can be removed. Until the list is in, and when it could not be read, the row
   * cannot be changed: its chosen ids would have no names. Nor can it without an optionsSource, which a gateway older
   * than the field leaves out.
   */
  loadOptions(row: SettingRow): void {
    if (!row.param.optionsSource) {
      row.optionsError = 'There is no list to choose from.';
      return;
    }
    const route = optionsSourceUrl(row.param.optionsSource);
    row.optionsLoading = true;
    row.optionsError = '';
    this.http.post<unknown>(route + 'lookup/all', {}).pipe(
      map(body => unwrapItems<any>(body).map(listedChoice)),
      switchMap(listed => {
        const ids = (row.value as string[]).filter(id => !listed.some(o => o.value === id));
        return (ids.length ? this.unlistedChoices(route, ids) : of<LookupSelectOption[]>([])).pipe(map(unlisted => ({ listed, unlisted })));
      }),
    ).subscribe({
      next: ({ listed, unlisted }) => {
        row.options = [...listed, ...unlisted];
        row.unlisted = unlisted.map(o => o.value);
        row.optionsLoading = false;
      },
      error: err => {
        row.optionsLoading = false;
        row.optionsError = extractApiErrorMessage(err, 'The choices could not be read.');
      },
    });
  }

  /**
   * The chosen ids the lookup leaves out, read by id (getallbyids, which also returns disabled entries). That
   * read failing leaves them unnamed, not the list unusable: each can still be removed.
   */
  private unlistedChoices(route: string, ids: string[]): Observable<LookupSelectOption[]> {
    return this.http.post<unknown>(route + 'getallbyids', { ids }).pipe(
      map(body => unwrapItems<any>(body)),
      map(found => ids.map(id => unlistedChoice(id, found.find(t => String(t?.id ?? '') === id)))),
      catchError(() => of(ids.map(id => ({ value: id, label: 'Disabled or no longer in the list' })))),
    );
  }

  onValueChange(row: SettingRow, value: any): void {
    row.value = value;
    row.changed = settingValue(row) !== settingValue({ ...row, value: row.original });
    disableRemovedUnlisted(row);
  }

  discard(): void {
    this.groups.flatMap(g => g.rows).forEach(r => { r.value = r.original; r.changed = false; disableRemovedUnlisted(r); });
  }

  /** Saves each changed parameter (PUT ModuleParameters/v1), then reads them again. */
  save(): void {
    const rows = this.changedRows;
    if (!rows.length || this.saving || !this.canUpdate) { return; }
    this.saving = true;
    forkJoin(rows.map(row => this.http.put<unknown>(getUrl('ModuleParameters'), {
      id: row.param.id, name: row.param.name, value: settingValue(row),
      description: row.param.description, valueType: row.param.valueType,
    }).pipe(
      map(body => { unwrapEnvelope(body); return null as string | null; }),
      catchError(err => of(`${row.param.displayName || row.param.name}: ${extractApiErrorMessage(err, 'not saved')}`)),
    ))).subscribe(failures => {
      this.saving = false;
      const failed = failures.filter((f): f is string => !!f);
      if (failed.length) {
        this.messageService.add({ severity: 'error', summary: 'Not saved', detail: failed.join(' · '), life: 8000 });
      } else {
        this.messageService.add({ severity: 'success', summary: 'Saved', detail: 'The settings were saved.', life: 3000 });
      }
      this.load();
    });
  }

  /** A category's icon on its card. */
  categoryIcon(category: string): string {
    return CATEGORY_LOOK[category]?.icon ?? 'pi-cog';
  }

  /** A category's icon colour on its card. */
  categoryColor(category: string): string {
    return CATEGORY_LOOK[category]?.color ?? 'var(--brand-text-muted)';
  }

  trackByCategory(_: number, g: SettingGroup): string { return g.category; }
  trackByRow(_: number, r: SettingRow): string { return r.param?.id; }
}
