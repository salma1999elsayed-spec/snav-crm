import { Component, DoCheck, OnInit, OnDestroy, ViewChild, ElementRef, inject } from '@angular/core';
import { CommonModule } from '@angular/common';
import { FormsModule } from '@angular/forms';
import { DialogModule } from 'primeng/dialog';
import { DropdownModule } from 'primeng/dropdown';
import { TooltipModule } from 'primeng/tooltip';
import { Router, NavigationEnd } from '@angular/router';
import { filter } from 'rxjs/operators';
import { Observable, Subscription, catchError, concatMap, finalize, from, map, of, toArray } from 'rxjs';
import { CrmDatePipe } from '../../shared/crm-date.pipe';
import { ServerPaging } from '../../shared/server-paging';
import { CrmListPaginatorComponent } from '../../shared/crm-list-paginator.component';
import { catalogErrorText } from '../../products/catalog.service';
import { QueueAdminService, QueueUser } from '../../queues/queue-admin.service';
import { CrmKnowledgeArticle, KnowledgeArticleApiService, KnowledgeArticleChange } from './knowledge-article-api.service';

interface KnowledgeArticle extends CrmKnowledgeArticle {
  selected: boolean;
}

/**
 * The Knowledge list at /crm/leads/knowledge: one page of articles at a time from the server (KnowledgeArticles/v1/page),
 * with the view, the search and the sort applied there. A loader shows while the page is read and the server's reason
 * with Try again when it cannot be; every change goes to the server first, and the page is read again after it.
 */
@Component({
  selector: 'app-knowledge',
  standalone: true,
  imports: [CrmListPaginatorComponent, CrmDatePipe, CommonModule, FormsModule, DialogModule, DropdownModule, TooltipModule],
 templateUrl: './knowlegde.component.html',
  styleUrl: './knowlegde.component.scss'
})
export class KnowledgeComponent  implements OnInit, OnDestroy, DoCheck {
  @ViewChild('editorRef') editorRef?: ElementRef<HTMLDivElement>;
  private sub = new Subscription();

  // ── Subnav (kept consistent with the rest of Service) ──────────
  activeTab = 'knowledge';
  tabs = [
    { key: 'cases',     label: 'Cases',     hasDropdown: true,  route: '/crm/leads/service' },
    { key: 'contacts',  label: 'Contacts',  hasDropdown: true,  route: '/crm/leads/contact-list' },
    { key: 'accounts',  label: 'Accounts',  hasDropdown: true,  route: '/crm/leads/accounts' },
    { key: 'analytics', label: 'Analytics', hasDropdown: false, route: '/crm/leads/analytics' },
    { key: 'knowledge', label: 'Knowledge', hasDropdown: true,  route: '/crm/leads/knowledge' },
  ];

  alertMessage = '';
  searchTerm = '';
  isPinned = false;

  // ── View selector (mirrors the Cases "List Views" dropdown) ────
  showViewMenu = false;
  viewSearch = '';
  activeView = 'All Articles';
  views = [
    'All Articles',
    'Archived Articles',
    'Draft Articles',
    'Published Articles',
  ];

  // ── Selection ────────────────────────────────────────────────────
  allSelected = false;

  // ── List Settings gear menu (New / Clone / Rename / Delete / Fields) ─
  showListSettingsMenu = false;
  showViewNameDialog = false;
  viewDialogMode: 'new' | 'clone' | 'rename' = 'new';
  newViewName = '';
  builtInViews = ['All Articles', 'Archived Articles', 'Draft Articles', 'Published Articles'];

  showFieldsDialog = false;
  visibleColumns: {
    summary: boolean;
    articleNumber: boolean;
    publishedDate: boolean;
    publicationStatus: boolean;
    validationStatus: boolean;
  } = {
    summary: true,
    articleNumber: true,
    publishedDate: true,
    publicationStatus: true,
    validationStatus: true,
  };

  // ── Sorting ──────────────────────────────────────────────────────
  sortColumn: keyof KnowledgeArticle | null = null;
  sortDir: 'asc' | 'desc' = 'asc';

  // ── Overflow menu (chevron after Delete Article) ────────────────
  showMoreMenu = false;

  // ── New / Edit Article dialog ───────────────────────────────────
  showArticleDialog = false;
  editingId: string | null = null;
    urlNameTouched = false;
  draftArticle: any = this.emptyArticle();

  // ── Quick view dialog ────────────────────────────────────────────
  showQuickView = false;
  quickViewArticle: KnowledgeArticle | null = null;

  // ── Assign dialog ────────────────────────────────────────────────
  showAssign = false;
  /** Null until one is chosen or typed: the editable dropdown shows its placeholder only with no value at all. */
  assignOwner: string | null = null;
  /** The people an article can be assigned to, from the HR employee list; a name can also be typed. */
  assignTargets: QueueUser[] = [];

  // ── Delete confirm ───────────────────────────────────────────────
  showDeleteConfirm = false;
  pendingDeleteIds: string[] = [];

  // ── Row action menu ──────────────────────────────────────────────
  openRowMenuId: string | null = null;

  // ── Data — starts empty, matching the real "0 items" empty state ─
  /** The articles of the page shown (selection and bulk actions work on these). */
  get articles(): KnowledgeArticle[] { return this.paging.pageRows; }

  private readonly articleApi = inject(KnowledgeArticleApiService);
  private readonly queueAdmin = inject(QueueAdminService);

  /** One page of articles from the server: the view (publication status), the search and the sort. */
  readonly paging = new ServerPaging<KnowledgeArticle>(
    (pageIndex, pageSize) => this.articleApi.page(pageIndex, pageSize, this.serverQuery()).pipe(
      map(page => ({ items: page.items.map(a => ({ ...a, selected: false })), total: page.total }))),
  );
  /** A change is on its way to the server: the actions wait for it. */
  busy = false;
  /** Why the article in the dialog was not saved. */
  saveError = '';
  private queryKey = '';
  private searchTimer?: ReturnType<typeof setTimeout>;

  private serverQuery() {
    const status: Record<string, string> = { 'Published Articles': 'Published', 'Draft Articles': 'Draft', 'Archived Articles': 'Archived' };
    const sortField = this.sortColumn ? this.sortColumn.charAt(0).toUpperCase() + this.sortColumn.slice(1) : '';
    return {
      search: this.searchTerm,
      filters: { PublicationStatus: status[this.activeView] ?? null },
      sort: sortField ? { field: sortField, dir: this.sortDir as 'asc' | 'desc' } : null,
    };
  }

  /** The view, the search or the sort changed (they are set from many places): page 1 again, typing debounced. */
  ngDoCheck(): void {
    const key = `${this.activeView}|${this.sortColumn}|${this.sortDir}`;
    const search = this.searchTerm || '';
    if (key !== this.queryKey) {
      this.queryKey = key;
      this.lastSearch = search;
      this.paging.reset();
    } else if (search !== this.lastSearch) {
      this.lastSearch = search;
      clearTimeout(this.searchTimer);
      this.searchTimer = setTimeout(() => this.paging.reset(), 300);
    }
  }
  private lastSearch = '';

  constructor(private router: Router) {
    this.sub.add(this.router.events.pipe(
      filter(e => e instanceof NavigationEnd)
    ).subscribe((e: any) => this.setActiveTab(e.url)));
    this.setActiveTab(this.router.url);
  }

  ngOnInit() {
    // The first page is read on the first check (ngDoCheck), with the view and sort the page starts with.
  }

  ngOnDestroy() {
    this.sub.unsubscribe();
    this.paging.dispose();
    clearTimeout(this.searchTimer);
  }
 
  setActiveTab(url: string) {
    if (url.includes('contact-list'))   this.activeTab = 'contacts';
    else if (url.includes('accounts'))  this.activeTab = 'accounts';
    else if (url.includes('analytics')) this.activeTab = 'analytics';
    else if (url.includes('service'))   this.activeTab = 'cases';
    else                                this.activeTab = 'knowledge';
  }

  navigate(tab: any) {
    if (!tab.route) return;
    this.router.navigateByUrl(tab.route);
  }

  togglePin() {
    this.isPinned = !this.isPinned;
  }

  // ── View dropdown ────────────────────────────────────────────────
get filteredViews() {
    if (!this.viewSearch) return this.views;
    return this.views.filter(v => v.toLowerCase().includes(this.viewSearch.toLowerCase()));
  }
 
  toggleViewMenu() {
    this.showViewMenu = !this.showViewMenu;
    this.viewSearch = '';
  }
 
  selectView(view: string) {
    this.activeView = view;
    this.showViewMenu = false;
  }

  isTableView = true;
  sortAscending = true;
  showHistoryPanel = false;

  toggleTableView(): void {
    this.isTableView = !this.isTableView;
    this.alertMessage = this.isTableView ? 'Table view enabled.' : 'Table view disabled.';
  }

  /** Reads the list from the server again, without the search. */
  refreshArticles(): void {
    this.searchTerm = '';
    this.lastSearch = '';
    this.paging.reset();
  }

  toggleSort(): void {
    this.sortAscending = !this.sortAscending;
    // By title on the server (ngDoCheck sees the sort change and asks again).
    this.sortColumn = 'title';
    this.sortDir = this.sortAscending ? 'asc' : 'desc';
    this.alertMessage = `Sorted ${this.sortAscending ? 'A → Z' : 'Z → A'}.`;
  }

  toggleHistoryPanel(): void {
    this.showHistoryPanel = !this.showHistoryPanel;
  }

  // ── List Settings gear menu ──────────────────────────────────────
  toggleListSettingsMenu() {
    this.showListSettingsMenu = !this.showListSettingsMenu;
  }

  openNewView() {
    this.viewDialogMode = 'new';
    this.newViewName = '';
    this.showViewNameDialog = true;
    this.showListSettingsMenu = false;
  }

  openCloneView() {
    this.viewDialogMode = 'clone';
    this.newViewName = `${this.activeView} (Clone)`;
    this.showViewNameDialog = true;
    this.showListSettingsMenu = false;
  }

  openRenameView() {
    if (this.builtInViews.includes(this.activeView)) {
      this.alertMessage = "Standard list views can't be renamed.";
      this.showListSettingsMenu = false;
      return;
    }
    this.viewDialogMode = 'rename';
    this.newViewName = this.activeView;
    this.showViewNameDialog = true;
    this.showListSettingsMenu = false;
  }

  saveViewName() {
    const name = this.newViewName.trim();
    if (!name) return;

    if (this.viewDialogMode === 'rename') {
      const idx = this.views.indexOf(this.activeView);
      if (idx > -1) this.views[idx] = name;
      this.activeView = name;
      this.alertMessage = 'List view renamed for this visit. List views here are not saved.';
    } else {
      this.views.push(name);
      this.activeView = name;
      this.alertMessage = `List view "${name}" added for this visit. List views here are not saved.`;
    }
    this.showViewNameDialog = false;
  }

  deleteCurrentView() {
    this.showListSettingsMenu = false;
    if (this.builtInViews.includes(this.activeView)) {
      this.alertMessage = "Standard list views can't be deleted.";
      return;
    }
    this.views = this.views.filter(v => v !== this.activeView);
    this.activeView = 'All Articles';
    this.alertMessage = 'List view removed for this visit.';
  }

  openFieldsDialog() {
    this.showFieldsDialog = true;
    this.showListSettingsMenu = false;
  }

  openSharingSettings() {
    this.showListSettingsMenu = false;
    this.alertMessage = "Sharing settings aren't wired up yet.";
  }

  resetColumnWidths() {
    this.showListSettingsMenu = false;
    this.alertMessage = 'Column widths reset to default.';
  }

  /** The page shown: the server applied the view, the search and the sort (serverQuery). */
  get filteredArticles(): KnowledgeArticle[] {
    return this.paging.items;
  }
 
  get selectedCount() {
    return this.articles.filter(a => a.selected).length;
  }
 
  get currentArticle(): KnowledgeArticle | undefined {
    return this.articles.find(a => a.id === this.editingId);
  }
 
  get wordCount(): number {
    const text = this.stripHtml(this.draftArticle.body).trim();
    return text ? text.split(/\s+/).length : 0;
  }
 
  sortBy(column: keyof KnowledgeArticle) {
    if (this.sortColumn === column) {
      this.sortDir = this.sortDir === 'asc' ? 'desc' : 'asc';
    } else {
      this.sortColumn = column;
      this.sortDir = 'asc';
    }
  }
 
  toggleSelectAll(event: any) {
    this.filteredArticles.forEach(a => a.selected = event.target.checked);
    this.allSelected = event.target.checked;
  }
 
  onRowSelect() {
    this.allSelected = this.filteredArticles.length > 0 && this.filteredArticles.every(a => a.selected);
  }
 
  // ── New / Edit Knowledge ──────────────────────────────────────────
  emptyArticle() {
    return { title: '', urlName: '', body: '', visibleInternal: true, visibleCustomer: false };
  }
 
  private slugify(text: string): string {
    return text.toLowerCase().trim().replace(/[^a-z0-9]+/g, '-').replace(/(^-+|-+$)/g, '');
  }
 
  private stripHtml(html: string): string {
    return (html || '').replace(/<[^>]*>/g, ' ').replace(/\s+/g, ' ').trim();
  }
 
  onTitleInput() {
    if (!this.editingId && !this.urlNameTouched) {
      this.draftArticle.urlName = this.slugify(this.draftArticle.title);
    }
  }
 
  onUrlNameInput() {
    this.urlNameTouched = true;
  }
 
  openNewArticle() {
    this.editingId = null;
    this.urlNameTouched = false;
    this.draftArticle = this.emptyArticle();
    this.saveError = '';
    this.showArticleDialog = true;
    // The dialog may be open already (Save & New): its editor is emptied for the next article.
    if (this.editorRef) { this.editorRef.nativeElement.innerHTML = ''; }
  }

  editArticle(article: KnowledgeArticle) {
    this.saveError = '';
    this.editingId = article.id;
    this.urlNameTouched = true;
    this.draftArticle = {
      title: article.title,
      urlName: article.urlName,
      body: article.body,
      visibleInternal: article.visibleInternal,
      visibleCustomer: article.visibleCustomer,
    };
    this.openRowMenuId = null;
    this.showArticleDialog = true;
  }
 
  onDialogShow() {
    if (this.editorRef) {
      this.editorRef.nativeElement.innerHTML = this.draftArticle.body || '';
    }
  }
 
  exec(cmd: string, value?: string) {
    document.execCommand(cmd, false, value);
    if (this.editorRef) this.editorRef.nativeElement.focus();
    this.onEditorInput();
  }
 
  onEditorInput() {
    if (this.editorRef) {
      this.draftArticle.body = this.editorRef.nativeElement.innerHTML;
    }
  }
  /**
   * Saves the article on the server first; the dialog closes once the server has it, and stays open with the
   * server's reason when it does not. `andNew` starts another article after a create.
   */
  saveArticle(andNew = false) {
    if (this.busy) return;
    const missing = [!this.draftArticle.title.trim() && 'a title', !this.draftArticle.urlName.trim() && 'a URL name'].filter(Boolean);
    if (missing.length) {
      this.saveError = `Enter ${missing.join(' and ')}.`;
      return;
    }
    const fields = {
      title: this.draftArticle.title.trim(),
      urlName: this.draftArticle.urlName.trim(),
      body: this.draftArticle.body,
      visibleInternal: this.draftArticle.visibleInternal,
      visibleCustomer: this.draftArticle.visibleCustomer,
    };
    const editing = this.currentArticle;
    if (this.editingId && !editing) {
      this.saveError = 'This article is no longer on this page. Close the dialog and open it again.';
      return;
    }
    const request: Observable<CrmKnowledgeArticle> = editing ? this.articleApi.update(editing, fields) : this.articleApi.create(fields);
    this.busy = true;
    this.saveError = '';
    request.pipe(finalize(() => { this.busy = false; })).subscribe({
      next: saved => {
        this.alertMessage = editing ? `"${saved.title}" was updated.` : `"${saved.title}" was created as a draft (${saved.articleNumber}).`;
        if (andNew && !editing) { this.openNewArticle(); } else { this.showArticleDialog = false; }
        this.paging.load();
      },
      error: err => { this.saveError = catalogErrorText(err, 'The article was not saved.'); },
    });
  }

  saveAndNew() {
    this.saveArticle(true);
  }

  // ── Quick view ───────────────────────────────────────────────────
  /** Shows the article as the page read it from the server. Nothing is written: a read must not change the article. */
  viewArticle(article: KnowledgeArticle) {
    this.quickViewArticle = article;
    this.showQuickView = true;
    this.openRowMenuId = null;
  }
 
  // ── Bulk / single actions ────────────────────────────────────────
  private requireSelection(): boolean {
    if (this.selectedCount === 0) {
      this.alertMessage = 'Select at least one record and try again.';
      return false;
    }
    return true;
  }
 
  /**
   * Runs one server change per article, one after another (one refused does not stop the rest), then reads the page
   * again and says what was done, and why any was not.
   */
  private runEach(targets: KnowledgeArticle[], change: (a: KnowledgeArticle) => Observable<unknown>,
    done: (count: number) => string, after?: () => void): void {
    if (this.busy || !targets.length) { return; }
    this.busy = true;
    this.openRowMenuId = null;
    from(targets).pipe(
      concatMap(a => change(a).pipe(
        map(() => ({ ok: true, title: a.title, reason: '' })),
        catchError(err => of({ ok: false, title: a.title, reason: catalogErrorText(err, 'The server did not take it.') })),
      )),
      toArray(),
      finalize(() => { this.busy = false; }),
    ).subscribe(results => {
      const saved = results.filter(r => r.ok).length;
      const refused = results.filter(r => !r.ok);
      this.alertMessage = [
        saved ? done(saved) : '',
        refused.length ? `"${refused[0].title}"${refused.length > 1 ? ` and ${refused.length - 1} more` : ''} not changed: ${refused[0].reason}` : '',
      ].filter(Boolean).join(' ');
      this.allSelected = false;
      after?.();
      this.paging.load();
    });
  }

  /** Sets the publication status on the server; the server stamps the published or archived date. */
  private setStatus(targets: KnowledgeArticle[], status: KnowledgeArticleChange['publicationStatus'], done: (count: number) => string): void {
    this.runEach(targets.filter(a => a.publicationStatus !== status), a => this.articleApi.update(a, { publicationStatus: status }), done);
  }

  onPublish(single?: KnowledgeArticle) {
    const targets = single ? [single] : (this.requireSelection() ? this.articles.filter(a => a.selected) : []);
    this.setStatus(targets, 'Published', n => n === 1 && targets.length === 1 ? `"${targets[0].title}" was published.` : `${n} articles were published.`);
  }

  onArchive(single?: KnowledgeArticle) {
    const targets = single ? [single] : (this.requireSelection() ? this.articles.filter(a => a.selected) : []);
    this.setStatus(targets, 'Archived', n => n === 1 && targets.length === 1 ? `"${targets[0].title}" was archived.` : `${n} articles were archived.`);
  }
 
  onAssign() {
    if (!this.requireSelection()) return;
    this.assignOwner = null;
    this.showAssign = true;
    if (!this.assignTargets.length) {
      // Comes back empty when the HR list cannot be read: a typed name still goes through.
      this.queueAdmin.users().subscribe(users => { this.assignTargets = users; });
    }
  }

  submitAssign() {
    const newOwner = (this.assignOwner ?? '').trim();
    if (!newOwner) { return; }
    const targets = this.articles.filter(a => a.selected);
    this.runEach(targets, a => this.articleApi.update(a, { owner: newOwner }),
      n => `${n} article${n === 1 ? '' : 's'} reassigned to ${newOwner}.`, () => { this.showAssign = false; });
  }
 
  onDeleteArticles(single?: KnowledgeArticle) {
    if (single) {
      this.pendingDeleteIds = [single.id];
      this.openRowMenuId = null;
    } else {
      if (!this.requireSelection()) return;
      this.pendingDeleteIds = this.articles.filter(a => a.selected).map(a => a.id);
    }
    this.showDeleteConfirm = true;
  }
 
  confirmDelete() {
    const ids = new Set(this.pendingDeleteIds);
    const targets = this.articles.filter(a => ids.has(a.id));
    this.runEach(targets, a => this.articleApi.delete(a.id), n => n === 1 ? 'Article deleted.' : `${n} articles deleted.`, () => {
      this.showDeleteConfirm = false;
      this.pendingDeleteIds = [];
    });
  }

  cancelDelete() {
    if (this.busy) { return; }
    this.showDeleteConfirm = false;
    this.pendingDeleteIds = [];
  }
 
  toggleRowMenu(id: string) {
    this.openRowMenuId = this.openRowMenuId === id ? null : id;
  }
 
  toggleMoreMenu() {
    this.showMoreMenu = !this.showMoreMenu;
  }
 
  deleteDraftSelected() {
    const drafts = this.articles.filter(a => a.selected && a.publicationStatus === 'Draft');
    this.showMoreMenu = false;
    if (!drafts.length) {
      this.alertMessage = 'No selected articles are drafts.';
      return;
    }
    this.runEach(drafts, a => this.articleApi.delete(a.id), n => n === 1 ? 'Draft deleted.' : `${n} drafts deleted.`);
  }
 
  restoreSelected() {
    const archived = this.articles.filter(a => a.selected && a.publicationStatus === 'Archived');
    this.showMoreMenu = false;
    if (!archived.length) {
      this.alertMessage = 'No selected articles are archived.';
      return;
    }
    this.setStatus(archived, 'Draft', n => n === 1 ? 'Article restored to Draft.' : `${n} articles restored to Draft.`);
  }
 
  changeOwnerFromMenu() {
    this.showMoreMenu = false;
    this.onAssign();
  }
}