import { HttpErrorResponse } from '@angular/common/http';
import { MessageService } from 'primeng/api';
import { Observable, Subject, of, throwError } from 'rxjs';

import { ListViewChange, ListViewService, ListViewVisibility, SavedListView } from './list-view.service';
import { ListViewController } from './list-view-controller';
import { ListLayout, NO_LAYOUT } from './list-columns';

/** The CRMListViews service in memory, with its rules: only the owner changes a view; ids are the server's. */
class ListViewServerStub {
  views: SavedListView[] = [];
  refusal: string | null = null;
  readFails = false;
  /** Set to hold the next write until it is answered. */
  hold: Subject<void> | null = null;
  /** The user's pinned view per record type (ListViews/v1/default). */
  pins: Record<string, string | null> = {};
  pinReadFails = false;
  private n = 0;

  defaultView(entityType: string): Observable<string | null> {
    if (this.pinReadFails) { return throwError(() => new HttpErrorResponse({ status: 500 })); }
    return of(this.pins[entityType] ?? null);
  }

  setDefaultView(entityType: string, key: string | null): Observable<string | null> {
    return this.answer(() => { this.pins[entityType] = key; return key; });
  }

  forType(entityType: string): Observable<SavedListView[]> {
    if (this.readFails) { return throwError(() => new HttpErrorResponse({ status: 500, error: { title: 'List views are down.' } })); }
    return of(this.views.filter(v => v.entityType === entityType));
  }

  create(entityType: string, name: string, visibility: ListViewVisibility, filters: Record<string, unknown>, layout: ListLayout = NO_LAYOUT): Observable<SavedListView> {
    return this.answer(() => {
      const view: SavedListView = {
        id: `00000000-0000-4000-8000-${String(++this.n).padStart(12, '0')}`, name: name.trim(), entityType, visibility, filters,
        columns: [...layout.columns], sort: layout.sort, isMine: true,
      };
      this.views.push(view);
      return view;
    });
  }

  update(view: SavedListView, change: ListViewChange): Observable<SavedListView> {
    return this.answer(() => {
      const next = { ...view, ...change, name: (change.name ?? view.name).trim() };
      this.views = this.views.map(v => v.id === view.id ? next : v);
      return next;
    });
  }

  delete(id: string): Observable<void> {
    return this.answer(() => { this.views = this.views.filter(v => v.id !== id); });
  }

  private answer<T>(apply: () => T): Observable<T> {
    if (this.refusal) {
      const reason = this.refusal;
      return throwError(() => ({ status: 403, error: { status: 403, title: 'Forbidden', errors: { ListView: [reason] } } }));
    }
    return new Observable<T>(sub => {
      const send = () => { sub.next(apply()); sub.complete(); };
      if (this.hold) { this.hold.subscribe(send); } else { send(); }
    });
  }
}

describe('ListViewController', () => {
  let server: ListViewServerStub;
  let messages: MessageService;
  let toasts: any[];
  let filters: Record<string, unknown>;
  let controller: ListViewController;

  const make = (type = 'contact') => new ListViewController(server as unknown as ListViewService, type, messages, {
    readFilters: () => ({ ...filters }),
    applyFilters: f => filters = { ...f },
  });

  beforeEach(() => {
    server = new ListViewServerStub();
    messages = new MessageService();
    toasts = [];
    spyOn(messages, 'add').and.callFake((m: any) => toasts.push(m));
    filters = { filterTitle: 'CFO' };
    controller = make();
  });

  afterEach(() => controller.destroy());

  it('reads the views of its record type from the server when the page opens', () => {
    server.views = [
      { id: 's1', name: 'Team', entityType: 'contact', visibility: 'AllUsers', filters: {}, isMine: false },
      { id: 's2', name: 'Accounts view', entityType: 'account', visibility: 'OnlyMe', filters: {}, isMine: true },
    ];
    controller = make();
    expect(controller.loading).toBeFalse();
    expect(controller.savedViews.map(v => v.name)).toEqual(['Team']);
  });

  it('says why the views were not read, shows none, and reads them again on Try again', () => {
    server.views = [{ id: 's1', name: 'Team', entityType: 'contact', visibility: 'AllUsers', filters: {}, isMine: false }];
    server.readFails = true;
    controller = make();
    expect(controller.error).toBe('List views are down.');
    expect(controller.savedViews).toEqual([]);

    server.readFails = false;
    controller.reload();
    expect(controller.error).toBe('');
    expect(controller.savedViews.map(v => v.name)).toEqual(['Team']);
  });

  it('saves the filters on screen as a view of its record type on the server, and selects what it answered', () => {
    let done: SavedListView | undefined;
    controller.save(false, 'Finance', 'all-users', v => done = v);
    expect(server.views.length).toBe(1);
    expect(done?.id).toBe(server.views[0].id);
    expect(controller.selected?.visibility).toBe('AllUsers');
    expect(controller.selected?.filters).toEqual({ filterTitle: 'CFO' });
    expect(controller.savedViews.map(v => v.name)).toEqual(['Finance']);
  });

  it('disables another write while one is on its way', () => {
    server.hold = new Subject<void>();
    controller.save(false, 'Finance', 'only-me');
    expect(controller.saving).toBeTrue();
    controller.save(false, 'Finance 2', 'only-me');
    server.hold.next();
    expect(controller.saving).toBeFalse();
    expect(server.views.map(v => v.name)).toEqual(['Finance']);
  });

  it("shows the server's reason when it refuses, and changes nothing on the page", () => {
    controller.save(false, 'Finance', 'only-me');
    server.refusal = 'Only the owner of a list view can change it.';
    let done = false;
    controller.setVisibility('public', () => done = true);
    expect(done).toBeFalse();
    expect(controller.selected?.visibility).toBe('OnlyMe');
    expect(toasts.pop()).toEqual(jasmine.objectContaining({ severity: 'error', detail: 'Only the owner of a list view can change it.' }));
  });

  it("restores a view's filters when it is selected and keeps new filters on Save Current Filters", () => {
    controller.save(false, 'Finance', 'only-me');
    const view = controller.selected!;
    filters = {};
    controller.clearSelection();
    controller.select(view);
    expect(filters).toEqual({ filterTitle: 'CFO' });

    filters = { filterTitle: 'CEO' };
    controller.saveFilters();
    expect(server.views[0].filters).toEqual({ filterTitle: 'CEO' });
    expect(controller.savedViews[0].filters).toEqual({ filterTitle: 'CEO' });
  });

  it('keeps names unique among your own views', () => {
    controller.save(false, 'Finance', 'only-me');
    controller.save(false, ' finance ', 'only-me');
    expect(server.views.length).toBe(1);
    expect(toasts.pop()).toEqual(jasmine.objectContaining({ severity: 'warn', detail: 'You already have a list view named "finance".' }));
  });

  it('renames, shares and deletes only a saved view of your own, never a built-in or shared one', () => {
    expect(controller.canRename('All Contacts')).toBeFalse();
    expect(controller.sharingValue()).toBeNull();
    let deleted = false;
    controller.delete('All Contacts', () => deleted = true);
    expect(deleted).toBeFalse();

    controller.save(false, 'Finance', 'only-me');
    let renamed: SavedListView | undefined;
    controller.save(true, 'Finance team', '', v => renamed = v);
    expect(renamed?.name).toBe('Finance team');
    expect(server.views.map(v => v.name)).toEqual(['Finance team']);
    expect(controller.sharingValue()).toBe('private');
    let shared = false;
    controller.setVisibility('public', () => shared = true);
    expect(shared).toBeTrue();
    expect(controller.selected?.visibility).toBe('AllUsers');
    controller.delete('All Contacts', () => deleted = true);
    expect(deleted).toBeTrue();
    expect(server.views).toEqual([]);
    expect(controller.savedViews).toEqual([]);
    expect(controller.selected).toBeNull();

    const team: SavedListView = { id: 's9', name: 'Team', entityType: 'contact', visibility: 'AllUsers', filters: {}, isMine: false };
    server.views = [team];
    controller.reload();
    controller.select(team);
    expect(controller.canRename('All Contacts')).toBeFalse();
    controller.delete('All Contacts');
    expect(server.views).toEqual([team]);
  });

  describe('columns, sort and the pinned default view', () => {
    let layout: ListLayout;
    let calls: string[];
    let builtIn: string | null;
    const makeWithLayout = (type = 'contact') => new ListViewController(server as unknown as ListViewService, type, messages, {
      readFilters: () => ({ ...filters }),
      applyFilters: f => { calls.push('filters'); filters = { ...f }; },
      readLayout: () => ({ columns: [...layout.columns], sort: layout.sort }),
      applyLayout: l => { calls.push('layout'); layout = { columns: [...l.columns], sort: l.sort }; },
      openBuiltIn: name => builtIn = name,
    });

    beforeEach(() => {
      layout = { columns: ['name', 'email'], sort: { field: 'email', direction: 'desc' } };
      calls = [];
      builtIn = null;
      controller.destroy();
      controller = makeWithLayout();
    });

    it('saves the columns and sort on screen with a new view, and puts them back before the filters reload the list', () => {
      controller.save(false, 'Finance', 'only-me');
      expect(server.views[0].columns).toEqual(['name', 'email']);
      expect(server.views[0].sort).toEqual({ field: 'email', direction: 'desc' });

      const view = controller.selected!;
      layout = { columns: [], sort: null };
      controller.select(view);
      expect(calls).toEqual(['layout', 'filters']);
      expect(layout).toEqual({ columns: ['name', 'email'], sort: { field: 'email', direction: 'desc' } });
    });

    it('keeps new columns and sort on Save Filters, Columns & Sort', () => {
      controller.save(false, 'Finance', 'only-me');
      layout = { columns: ['email', 'name', 'phone'], sort: null };
      controller.saveFilters();
      expect(server.views[0].columns).toEqual(['email', 'name', 'phone']);
      expect(server.views[0].sort).toBeNull();
      expect(toasts.pop().detail).toBe('Finance now keeps these filters, columns and sort.');
    });

    it('puts the default columns back when leaving a saved view for a built-in one, not between built-in views', () => {
      controller.clearSelection();
      expect(calls).toEqual([]);
      controller.save(false, 'Finance', 'only-me');
      controller.clearSelection();
      expect(calls).toEqual(['layout']);
      expect(layout).toEqual({ columns: [], sort: null });
    });

    it('opens the pinned saved view once both the views and the pin are read', async () => {
      server.views = [{ id: 's1', name: 'Team', entityType: 'contact', visibility: 'AllUsers', filters: { filterTitle: 'VP' }, columns: ['phone'], isMine: false }];
      server.pins['contact'] = 's1';
      controller.destroy();
      controller = makeWithLayout();
      expect(controller.selected).toBeNull(); // never while the page is being built
      await Promise.resolve();
      expect(controller.selected?.id).toBe('s1');
      expect(filters).toEqual({ filterTitle: 'VP' });
      expect(layout.columns).toEqual(['phone']);
      expect(controller.isPinned('all')).toBeTrue();
    });

    it('opens a pinned built-in view through the page, and nothing without a pin or when the pin is not read', async () => {
      server.pins['contact'] = 'builtin:my-contacts';
      controller.destroy();
      controller = makeWithLayout();
      await Promise.resolve();
      expect(builtIn).toBe('my-contacts');
      expect(controller.selected).toBeNull();

      server.pins['contact'] = null;
      builtIn = null;
      controller.destroy();
      controller = makeWithLayout();
      await Promise.resolve();
      expect(builtIn).toBeNull();

      server.pins['contact'] = 'builtin:my-contacts';
      server.pinReadFails = true;
      controller.destroy();
      controller = makeWithLayout();
      await Promise.resolve();
      expect(builtIn).toBeNull();
      expect(controller.pinned).toBeNull();
    });

    it('does not open the pinned view when the user chose one first, or after the page closed', async () => {
      server.pins['contact'] = 'builtin:my-contacts';
      controller.destroy();
      controller = makeWithLayout();
      controller.clearSelection();
      await Promise.resolve();
      expect(builtIn).toBeNull();

      controller = makeWithLayout();
      controller.destroy();
      await Promise.resolve();
      expect(builtIn).toBeNull();
    });

    it('pins the view on screen, unpins it on a second click, and forgets a pin whose view is deleted', () => {
      controller.togglePin('all', 'All Contacts');
      expect(server.pins['contact']).toBe('builtin:all');
      expect(controller.isPinned('all')).toBeTrue();
      expect(controller.isPinned('mine')).toBeFalse();
      controller.togglePin('all', 'All Contacts');
      expect(server.pins['contact']).toBeNull();
      expect(toasts.pop().summary).toBe('Default view unpinned');

      controller.save(false, 'Finance', 'only-me');
      controller.togglePin('all', 'All Contacts');
      expect(server.pins['contact']).toBe(controller.selected!.id);
      expect(toasts.pop().detail).toBe('The list opens with "Finance".');
      controller.delete('All Contacts');
      expect(controller.pinned).toBeNull();
    });

    it('says how to keep columns once they are applied', () => {
      controller.columnsChanged();
      expect(toasts.pop().detail).toContain('New or Clone');
      controller.save(false, 'Finance', 'only-me');
      controller.columnsChanged();
      expect(toasts.pop().detail).toContain('keep them in "Finance"');
    });
  });
});
