import { HttpClient } from '@angular/common/http';
import { Injectable } from '@angular/core';
import { Observable, map } from 'rxjs';

import { getUrl } from 'src/environments/environment';
import { unwrapEnvelope, unwrapItems } from '../api/crm-api.contract';
import { GUID_PATTERN } from '../crm-payload.util';
import { currentUserId } from './user-display.util';
import { postGetAll } from '../api/crm-get-all';
import { ListLayout, ListSort, NO_LAYOUT, listSortOf } from './list-columns';

export type ListViewVisibility = 'OnlyMe' | 'AllUsers';

/** A saved list view: a named set of filters on one record type, with its columns and sort. */
export interface SavedListView {
  id: string;
  name: string;
  /** "lead", "contact", "account", "campaign"... */
  entityType: string;
  visibility: ListViewVisibility;
  /** The list page's own filter fields, as it saved them (the server keeps them as FiltersJson). */
  filters: Record<string, unknown>;
  /** The visible column keys in order; empty: the page's default columns. */
  columns?: string[];
  /** The order the view opens in; null: the page's default order. */
  sort?: ListSort | null;
  /** False for a view another user shared: it can be used but not changed. */
  isMine: boolean;
}

/** What a view's owner can change: the name, who sees it, its filters, columns and sort. */
export type ListViewChange = Partial<Pick<SavedListView, 'name' | 'visibility' | 'filters' | 'columns' | 'sort'>>;

/** The key a pinned built-in view is kept under ("builtin:<the page's name for it>"). */
export const BUILT_IN_VIEW_PREFIX = 'builtin:';

export function builtInViewKey(name: string): string {
  return BUILT_IN_VIEW_PREFIX + name;
}

/** A ListViewResponse as the list pages read it. */
export function listViewFromServer(s: any, entityType = ''): SavedListView {
  let filters: unknown = {};
  try { filters = s?.filtersJson ? JSON.parse(s.filtersJson) : {}; } catch { filters = {}; }
  const ownerId = String(s?.ownerId ?? '').trim();
  return {
    id: String(s?.id ?? ''),
    name: String(s?.name ?? ''),
    entityType: s?.entityType || entityType,
    visibility: s?.visibility === 'AllUsers' ? 'AllUsers' : 'OnlyMe',
    filters: filters && typeof filters === 'object' && !Array.isArray(filters) ? filters as Record<string, unknown> : {},
    // A view saved before views kept columns has none: the page shows its defaults.
    columns: Array.isArray(s?.columns) ? s.columns.filter((c: unknown): c is string => typeof c === 'string' && !!c) : [],
    sort: listSortOf(s?.sortField, s?.sortDirection),
    // The gateway may leave a false IsMine out of the answer: then the owner decides.
    isMine: typeof s?.isMine === 'boolean' ? s.isMine : (!ownerId || ownerId.toLowerCase() === currentUserId().toLowerCase()),
  };
}

/** The caller's own views first, then by name. */
export function sortListViews(views: SavedListView[]): SavedListView[] {
  return [...views].sort((a, b) => Number(b.isMine) - Number(a.isMine) || a.name.localeCompare(b.name));
}

/** A view's columns and sort as the server takes them: empty columns and "" clear back to the page's defaults. */
function layoutBody(layout: ListLayout): { columns: string[]; sortField: string; sortDirection: string | null } {
  return {
    columns: [...layout.columns],
    sortField: layout.sort?.field ?? '',
    sortDirection: layout.sort ? layout.sort.direction : null,
  };
}

/**
 * Saved list views (CRMListViews), on the server: a list page reads the views of its record type when it opens (the
 * caller's own and those other users shared with all users) and writes each change to the server, showing what the
 * server answers. Nothing is kept on the device. As in a standard CRM, a view is visible to its owner only or to all
 * users, and only its owner renames, changes or deletes it (the server refuses anyone else, with its reason). Each
 * user also pins the view a record type opens with (their default), which changes no one's view.
 */
@Injectable({ providedIn: 'root' })
export class ListViewService {

  constructor(private http: HttpClient) { }

  /** The views of a record type (ListViews/v1/GetAll), the caller's own first, then by name. */
  forType(entityType: string): Observable<SavedListView[]> {
    return postGetAll(this.http, 'ListViews', { entityType }).pipe(map(body => sortListViews(
      unwrapItems<any>(body)
        .map(s => listViewFromServer(s, entityType))
        .filter(v => GUID_PATTERN.test(v.id) && v.entityType === entityType))));
  }

  create(entityType: string, name: string, visibility: ListViewVisibility, filters: Record<string, unknown>,
    layout: ListLayout = NO_LAYOUT): Observable<SavedListView> {
    return this.http.post<unknown>(getUrl('ListViews'), {
      name: name.trim(), entityType, visibility, filtersJson: JSON.stringify(filters ?? {}), ...layoutBody(layout),
    }).pipe(map(body => saved(unwrapEnvelope<any>(body), entityType)));
  }

  /** Renames, re-shares or re-filters one of the caller's views. The server replaces each field, so the rest goes back as it is. */
  update(view: SavedListView, change: ListViewChange): Observable<SavedListView> {
    const next = { ...view, ...change };
    return this.http.put<unknown>(getUrl('ListViews'), {
      id: view.id, name: next.name.trim(), visibility: next.visibility, filtersJson: JSON.stringify(next.filters ?? {}),
      ...layoutBody({ columns: next.columns ?? [], sort: next.sort ?? null }),
    }).pipe(map(body => saved(unwrapEnvelope<any>(body), view.entityType)));
  }

  delete(id: string): Observable<void> {
    return this.http.delete<unknown>(getUrl('ListViews') + id).pipe(map(body => { unwrapEnvelope(body); }));
  }

  /** The caller's pinned view of a record type: a saved view's id, "builtin:<name>", or null. */
  defaultView(entityType: string): Observable<string | null> {
    return this.http.get<unknown>(getUrl('ListViews') + 'default/' + encodeURIComponent(entityType))
      .pipe(map(body => viewKeyOf(unwrapEnvelope<any>(body))));
  }

  /** Pins a view as the caller's default for a record type; null unpins. */
  setDefaultView(entityType: string, viewKey: string | null): Observable<string | null> {
    return this.http.put<unknown>(getUrl('ListViews') + 'default', { entityType, viewKey })
      .pipe(map(body => viewKeyOf(unwrapEnvelope<any>(body))));
  }
}

function viewKeyOf(row: any): string | null {
  return typeof row?.viewKey === 'string' && row.viewKey ? row.viewKey : null;
}

/** A view the server answered a write with, which must carry its id. */
function saved(row: any, entityType: string): SavedListView {
  const view = listViewFromServer(row, entityType);
  if (!GUID_PATTERN.test(view.id)) { throw new Error('The server answered without the list view.'); }
  return view;
}
