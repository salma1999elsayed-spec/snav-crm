import { MessageService } from 'primeng/api';
import { Observable, Subscription } from 'rxjs';
import { finalize } from 'rxjs/operators';

import { catalogErrorText } from '../products/catalog.service';
import { ListLayout, NO_LAYOUT } from './list-columns';
import {
  BUILT_IN_VIEW_PREFIX, ListViewService, ListViewVisibility, SavedListView, builtInViewKey, sortListViews,
} from './list-view.service';

/**
 * What a list page hands the controller: how to read and restore its own filter fields and, when the page has
 * picked columns and a sort, those too (a page without them saves filters only). `openBuiltIn` opens one of the
 * page's built-in views by its name, for a user whose pinned default is a built-in view.
 */
export interface ListViewPage {
  readFilters(): Record<string, unknown>;
  applyFilters(filters: Record<string, unknown>): void;
  readLayout?(): ListLayout;
  /** Called before applyFilters, which reloads the list: the page only sets its columns and sort here. */
  applyLayout?(layout: ListLayout): void;
  openBuiltIn?(name: string): void;
  /** A saved view was selected, by the user or as their pinned default: the page shows its name. */
  selected?(view: SavedListView): void;
}

/** The page's radio values ("only-me"/"all-users" in New, "private"/"public" in Sharing). */
export function toListViewVisibility(value: string): ListViewVisibility {
  return value === 'all-users' || value === 'public' ? 'AllUsers' : 'OnlyMe';
}

/** Why a list view call failed, in the server's words. */
export function listViewErrorText(err: unknown): string {
  return catalogErrorText(err, 'The server did not answer.');
}

/**
 * The saved-views half of a list page (CRMListViews): the views of one record type, the one selected, and New /
 * Clone / Rename / Delete / Sharing / Save view / Pin against ListViewService. A saved view keeps the page's filters,
 * visible columns (in order) and sort. The views are read from the server when the page opens (`loading` meanwhile,
 * `error` with `reload` when the read fails) and every change is written to the server first: what the page shows is
 * the server's answer. While a change is on its way `saving` is set and another is not sent. The page keeps its
 * built-in views; selecting one of those clears the selection here (and, coming from a saved view, puts the default
 * columns and sort back). The user's pinned default view opens once both the views and the pin are read. Each action
 * reports to the user itself; `onDone` runs once the server has taken the change.
 */
export class ListViewController {
  savedViews: SavedListView[] = [];
  selected: SavedListView | null = null;
  /** The views are being read from the server: the view picker shows a loader. */
  loading = false;
  /** Why the views were not read; the view picker shows it with Try again. */
  error = '';
  /** A change is on its way to the server: the dialogs' Save buttons are disabled. */
  saving = false;
  /** The user's default view of this record type: a saved view's id, "builtin:<name>", or null. */
  pinned: string | null = null;
  private pinRead = false;
  private viewsRead = false;
  private defaultOpened = false;
  private destroyed = false;
  private request?: Subscription;
  private pinRequest?: Subscription;
  private write?: Subscription;

  constructor(
    private service: ListViewService,
    private entityType: string,
    private messages: MessageService,
    private page: ListViewPage,
  ) {
    this.reload();
    this.pinRequest = this.service.defaultView(this.entityType).subscribe({
      next: key => { this.pinned = key; this.pinRead = true; this.openDefault(); },
      // Without the pin the page opens its first view, as before.
      error: () => { this.pinRead = true; },
    });
  }

  /** Reads the views of the record type from the server. */
  reload(): void {
    this.request?.unsubscribe();
    this.savedViews = [];
    this.error = '';
    this.loading = true;
    this.request = this.service.forType(this.entityType).pipe(finalize(() => { this.loading = false; })).subscribe({
      next: views => {
        this.savedViews = views;
        // One deleted elsewhere is no longer selected.
        if (this.selected) { this.selected = views.find(v => v.id === this.selected!.id) ?? null; }
        this.viewsRead = true;
        this.openDefault();
      },
      error: err => { this.error = listViewErrorText(err); },
    });
  }

  select(view: SavedListView): void {
    this.selected = view;
    this.defaultOpened = true;
    this.page.selected?.(view);
    this.page.applyLayout?.({ columns: view.columns ?? [], sort: view.sort ?? null });
    this.page.applyFilters(view.filters ?? {});
  }

  /** A built-in view was chosen. Coming from a saved view, the page's default columns and sort come back. */
  clearSelection(): void {
    const had = this.selected;
    this.selected = null;
    this.defaultOpened = true;
    if (had && (had.columns?.length || had.sort)) { this.page.applyLayout?.(NO_LAYOUT); }
  }

  /** Rename needs one of the caller's own views; reports why not otherwise. */
  canRename(builtInLabel: string): boolean {
    if (this.selected?.isMine) { return true; }
    this.messages.add({
      severity: 'info', summary: 'Rename',
      detail: this.selected
        ? 'Only the owner can rename a shared view. Clone it instead.'
        : `"${builtInLabel}" is built in and cannot be renamed. Clone it instead.`,
    });
    return false;
  }

  /** New and Clone save the filters, columns and sort on screen now; Rename only changes the name. */
  save(rename: boolean, name: string, visibility: string, onDone?: (view: SavedListView) => void): void {
    if (this.saving) { return; }
    const view = rename ? this.selected : null;
    const problem = this.nameProblem(name, view?.id);
    if (problem) {
      this.messages.add({ severity: 'warn', summary: 'Not saved', detail: problem, life: 4000 });
      return;
    }
    if (view && !view.isMine) {
      this.messages.add({ severity: 'warn', summary: 'Not saved', detail: `"${view.name}" was shared by another user. Clone it to make your own.` });
      return;
    }
    // A page without columns and sort (Campaigns) saves its filters only.
    const filters = this.page.readFilters();
    const request = view
      ? this.service.update(view, { name })
      : this.page.readLayout
        ? this.service.create(this.entityType, name, toListViewVisibility(visibility), filters, this.page.readLayout())
        : this.service.create(this.entityType, name, toListViewVisibility(visibility), filters);
    this.send(request, 'Not saved', saved => {
      this.put(saved);
      this.selected = saved;
      this.messages.add({ severity: 'success', summary: 'List View Saved', detail: saved.name });
      onDone?.(saved);
    });
  }

  /** Saves the filters, columns and sort on screen into the selected view. */
  saveFilters(): void {
    const view = this.selected;
    if (!view) {
      this.messages.add({ severity: 'info', summary: 'Choose a saved view', detail: 'Built-in views cannot be changed. Use New to save these filters and columns as a view.' });
      return;
    }
    if (!view.isMine) {
      this.messages.add({ severity: 'warn', summary: 'Not saved', detail: `"${view.name}" was shared by another user. Clone it to make your own.` });
      return;
    }
    if (this.saving) { return; }
    const layout = this.page.readLayout?.();
    const change = layout ? { filters: this.page.readFilters(), columns: layout.columns, sort: layout.sort } : { filters: this.page.readFilters() };
    this.send(this.service.update(view, change), 'Not saved', saved => {
      this.put(saved);
      this.selected = saved;
      this.messages.add({
        severity: 'success', summary: 'List view saved',
        detail: this.page.readLayout ? `${saved.name} now keeps these filters, columns and sort.` : `${saved.name} now keeps these filters.`,
      });
    });
  }

  /** Deletes the selected view; built-in views stay. */
  delete(builtInLabel: string, onDone?: () => void): void {
    const view = this.selected;
    if (!view) {
      this.messages.add({ severity: 'info', summary: 'Built-in view', detail: `"${builtInLabel}" is built in and cannot be deleted.` });
      return;
    }
    if (!view.isMine) {
      this.messages.add({ severity: 'warn', summary: 'Not deleted', detail: `"${view.name}" was shared by another user, so only they can delete it.` });
      return;
    }
    if (this.saving) { return; }
    this.send(this.service.delete(view.id), 'Not deleted', () => {
      this.savedViews = this.savedViews.filter(v => v.id !== view.id);
      if (this.selected?.id === view.id) { this.selected = null; }
      if (this.pinned === view.id) { this.pinned = null; }
      this.messages.add({ severity: 'success', summary: 'List view deleted', detail: view.name });
      onDone?.();
    });
  }

  /** The Sharing dialog's starting value ("private"/"public"), or null when it cannot open. */
  sharingValue(): string | null {
    if (this.selected?.isMine) { return this.selected.visibility === 'AllUsers' ? 'public' : 'private'; }
    this.messages.add({
      severity: 'info', summary: 'Sharing',
      detail: this.selected ? 'Only the owner can change who sees this view.' : 'Built-in views are visible to everyone.',
    });
    return null;
  }

  /** Changes who sees the selected view; a built-in view needs nothing saved. */
  setVisibility(value: string, onDone?: () => void): void {
    const view = this.selected;
    if (!view) { onDone?.(); return; }
    if (this.saving) { return; }
    this.send(this.service.update(view, { visibility: toListViewVisibility(value) }), 'Not saved', saved => {
      this.put(saved);
      this.selected = saved;
      this.messages.add({
        severity: 'success', summary: 'Sharing saved',
        detail: saved.visibility === 'AllUsers' ? 'All users can see this list view.' : 'Only you can see this list view.',
      });
      onDone?.();
    });
  }

  /** After the column picker: the columns are on screen; says how to keep them. */
  columnsChanged(): void {
    const view = this.selected;
    this.messages.add({
      severity: 'success', summary: 'Columns updated', life: 4000,
      detail: view?.isMine
        ? `Use "Save Filters, Columns & Sort" to keep them in "${view.name}".`
        : 'Use New or Clone in the list view menu to keep them in a view of your own.',
    });
  }

  /** The key of the view on screen: the selected saved view, or the page's built-in one. */
  currentKey(builtInName: string): string {
    return this.selected ? this.selected.id : builtInViewKey(builtInName);
  }

  /** Whether the view on screen is the user's default. */
  isPinned(builtInName: string): boolean {
    return !!this.pinned && this.pinned === this.currentKey(builtInName);
  }

  /** Pins the view on screen as the user's default for this record type, or unpins it when it already is. */
  togglePin(builtInName: string, label: string): void {
    if (this.saving) { return; }
    const key = this.isPinned(builtInName) ? null : this.currentKey(builtInName);
    const name = this.selected?.name ?? label;
    this.send(this.service.setDefaultView(this.entityType, key), 'Not pinned', answer => {
      this.pinned = answer;
      this.messages.add({
        severity: 'success', summary: answer ? 'Default view pinned' : 'Default view unpinned',
        detail: answer ? `The list opens with "${name}".` : 'The list opens with its first view.',
      });
    });
  }

  destroy(): void {
    this.destroyed = true;
    this.request?.unsubscribe();
    this.pinRequest?.unsubscribe();
    this.write?.unsubscribe();
  }

  /**
   * Once both are read, opens the user's pinned view, unless they already chose one. Always after the current task:
   * the answers can come while the page is still being built, before the fields its view change uses.
   */
  private openDefault(): void {
    if (this.defaultOpened || !this.pinRead || !this.viewsRead || !this.pinned) { return; }
    queueMicrotask(() => this.openPinned());
  }

  private openPinned(): void {
    if (this.defaultOpened || this.destroyed || !this.pinned) { return; }
    this.defaultOpened = true;
    if (this.pinned.startsWith(BUILT_IN_VIEW_PREFIX)) {
      this.page.openBuiltIn?.(this.pinned.slice(BUILT_IN_VIEW_PREFIX.length));
      return;
    }
    const view = this.savedViews.find(v => v.id === this.pinned);
    if (view) { this.select(view); }
  }

  /** Sends one change; the server's reason is shown when it refuses. */
  private send<T>(request: Observable<T>, refusedSummary: string, done: (answer: T) => void): void {
    this.saving = true;
    this.write = request.pipe(finalize(() => { this.saving = false; })).subscribe({
      next: done,
      error: err => this.messages.add({ severity: 'error', summary: refusedSummary, detail: listViewErrorText(err), life: 6000 }),
    });
  }

  /** The server's copy of a view, in place of the one shown. */
  private put(view: SavedListView): void {
    this.savedViews = sortListViews([...this.savedViews.filter(v => v.id !== view.id), view]);
  }

  /** A name the server would refuse, or one of the caller's own views of this type already has. */
  private nameProblem(name: string, exceptId?: string): string | null {
    const trimmed = name.trim();
    if (!trimmed) { return 'Give the list view a name.'; }
    if (trimmed.length > 100) { return 'A list view name is at most 100 characters.'; }
    const taken = this.savedViews.some(v =>
      v.id !== exceptId && v.isMine && v.name.toLowerCase() === trimmed.toLowerCase());
    return taken ? `You already have a list view named "${trimmed}".` : null;
  }
}
