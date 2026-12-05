import { AfterViewInit, Component, ElementRef, HostListener, OnInit, ViewChild } from '@angular/core';
import { CommonModule } from '@angular/common';
import { RouterModule } from '@angular/router';
import { LeadsService } from 'src/app/pages/CRM/leads/leads.service';
import { CRM_PERMISSIONS, PermissionService } from '../permission/permission.service';
import { filter } from 'rxjs/operators';
import { Router, NavigationEnd } from '@angular/router';
import { NotificationBellComponent } from '../shared/notifications/notification-bell.component';
import { CrmUsersService } from '../shared/crm-users.service';
import { MenuItem } from 'primeng/api';
import { MenuModule } from 'primeng/menu';
import { SALES_NAV_ITEMS, SalesNavItem, activeSalesItem } from '../shared/sales-management-nav';
@Component({
  selector: 'app-leads',
  standalone: true,
  imports: [CommonModule, RouterModule, MenuModule, NotificationBellComponent],
  templateUrl: './leads.component.html',
  styleUrls: ['./leads.component.css']
})
export class LeadsComponent implements OnInit, AfterViewInit {

  pipelineStages: string[] = [
    'Leads', 'Contacts', 'Accounts', 'Opportunities',
    'Products', 'Price Books', 'Calendar', 'Analytics'
  ];

  /**
   * Each tab's icon and tone. A tone names a curated tint of the brand family (--tab-<tone>-bg / -border / -text in
   * assets/scss/_brand.scss): a pastel fill, its border and the icon/label accent; the open tab deepens it and gets the
   * gold line (leads.component.css).
   */
  readonly stageMeta: Record<string, { icon: string; tone: string }> = {
    'Leads':            { icon: 'pi pi-users', tone: 'emerald' },
    'Contacts':         { icon: 'pi pi-user', tone: 'sapphire' },
    'Accounts':         { icon: 'pi pi-building', tone: 'indigo' },
    'Opportunities':    { icon: 'pi pi-star', tone: 'gold' },
    'Price Books':      { icon: 'pi pi-tag', tone: 'slate' },
    'Products':         { icon: 'pi pi-box', tone: 'teal' },
    'Contracts':        { icon: 'pi pi-file-edit', tone: 'slate' },
    'Calendar':         { icon: 'pi pi-calendar', tone: 'violet' },
    'Analytics':        { icon: 'pi pi-chart-bar', tone: 'cobalt' },
    'Campaigns':        { icon: 'pi pi-megaphone', tone: 'sand' },
    'Queues':           { icon: 'pi pi-inbox', tone: 'slate' },
    'Sales Management': { icon: 'pi pi-briefcase', tone: 'amber' },
  };

  // ── Sales Management menu ─────────────────────────────────────────
  readonly salesStage = 'Sales Management';
  /** The items the user may see (their .Get permission), in sales-cycle order. */
  salesItems: SalesNavItem[] = [];
  /** The item whose list or record is open, if any. */
  activeSales: SalesNavItem | null = null;
  salesMenuItems: MenuItem[] = [];
  salesMenuOpen = false;

  // ── Tab row: scrolls sideways on a narrow screen, with ‹ › instead of a scrollbar ──
  @ViewChild('tabStrip') tabStrip?: ElementRef<HTMLElement>;
  canScrollLeft = false;
  canScrollRight = false;

  ngAfterViewInit(): void {
    // After this check: the buttons change the view.
    setTimeout(() => this.revealActiveTab());
  }

  @HostListener('window:resize')
  updateTabScroll(): void {
    const el = this.tabStrip?.nativeElement;
    if (!el) { this.canScrollLeft = this.canScrollRight = false; return; }
    this.canScrollLeft = el.scrollLeft > 1;
    this.canScrollRight = el.scrollLeft + el.clientWidth < el.scrollWidth - 1;
  }

  /** Moves the row by most of its width, so the next tabs come into view. */
  scrollTabs(direction: 1 | -1): void {
    const el = this.tabStrip?.nativeElement;
    if (!el) { return; }
    el.scrollBy({ left: direction * Math.max(160, el.clientWidth * 0.7), behavior: 'smooth' });
  }

  /** Keeps the open section's tab in view, e.g. Sales Management opened from a link. */
  private revealActiveTab(): void {
    const el = this.tabStrip?.nativeElement;
    el?.querySelector<HTMLElement>('.path-step.active')?.scrollIntoView({ block: 'nearest', inline: 'nearest' });
    this.updateTabScroll();
  }

  selectedStatus: string = 'Leads';
  currentStage: string = 'Leads';
  isHomePage = false;
  hidePipeline = false;
  activeServiceTab = '';

  pagePermissions: any;
  loading = true;

  constructor(
    public dataService: LeadsService,
    private router: Router,
    private permissionService: PermissionService,
    private crmUsers: CrmUsersService,
  ) { }


  async ngOnInit() {
    // Every CRM page names the users behind ids (owners, "created by") once this list is in.
    this.crmUsers.users().subscribe();
    this.router.events.pipe(
      filter(e => e instanceof NavigationEnd)
    ).subscribe((e: any) => {
      this.isHomePage = e.url.includes('/home');
            this.setServiceSection(e.url);
             this.syncPipelineFromUrl(e.url);
      setTimeout(() => this.revealActiveTab());
    });
    this.isHomePage = this.router.url.includes('/home');
        this.setServiceSection(this.router.url);
        this.syncPipelineFromUrl(this.router.url);


    const [canUpdate, canConvert, canView, canChangeState, canAdd] = await Promise.all([
      this.permissionService.hasPermission(CRM_PERMISSIONS.LEADS.UPDATE),
      this.permissionService.hasPermission(CRM_PERMISSIONS.LEADS.CONVERT_LEAD_TO_OPPORTUNITY),
      this.permissionService.hasPermission(CRM_PERMISSIONS.LEADS.GET),
      this.permissionService.hasPermission(CRM_PERMISSIONS.LEADS.CHANGE_LEAD_STATE),
      this.permissionService.hasPermission(CRM_PERMISSIONS.LEADS.ADD)
    ]);

    this.pagePermissions = { canUpdate, canConvert, canView, canChangeState, canAdd };
    this.loading = false;
    await this.loadSalesItems();
  }

  /** Each Sales Management item shows only to users granted its .Get permission. */
  private async loadSalesItems(): Promise<void> {
    const granted = await Promise.all(SALES_NAV_ITEMS.map(item => this.permissionService.hasPermission(item.viewPermission)));
    this.salesItems = SALES_NAV_ITEMS.filter((_, i) => granted[i] === true);
    this.buildSalesMenu();
  }

  private buildSalesMenu(): void {
    this.salesMenuItems = this.salesItems.map(item => ({
      label: item.label,
      icon: item.icon,
      routerLink: [item.link],
      styleClass: item === this.activeSales ? 'crm-sales-menu-active' : '',
      command: () => { this.selectedStatus = item.label; this.currentStage = this.salesStage; },
    }));
  }
setServiceSection(url: string) {
  // The tab strip shows on every list and detail page of Leads, Contacts, Accounts and
  // Opportunities — Lead Detail included, where it used to be hidden — so the user can move
  // between entities from any record without going back to a list first.
  const noPipelineRoutes = ['/service', '/your-account', '/knowledge'];
  this.hidePipeline = noPipelineRoutes.some(r => url.includes(r)) && !url.includes('contact-list') && !url.includes('accounts');

  if (this.hidePipeline) {
    if (url.includes('/service'))          { this.selectedStatus = 'Service';     this.currentStage = 'Service'; }
    else if (url.includes('/your-account')){ this.selectedStatus = 'Your Account';this.currentStage = 'Your Account'; }
    else if (url.includes('/knowledge'))   { this.selectedStatus = 'Knowledge';   this.currentStage = 'Knowledge'; }
  }

  if (url.includes('contact-list'))        this.activeServiceTab = 'contacts';
  else if (url.includes('accounts'))       this.activeServiceTab = 'accounts';
  else if (url.includes('analytics'))      this.activeServiceTab = 'analytics';
  else if (url.includes('service'))        this.activeServiceTab = 'cases';
  else                                     this.activeServiceTab = '';
}
 navigateService(route: string | null) {
    if (!route) return;
    this.router.navigateByUrl(route);
  }
  navigateTo(stage: string) {
    if (stage === 'Campaigns') {
      this.router.navigateByUrl('/crm/leads/campaigns');
      return;
    }

    this.selectedStatus = stage;
    this.currentStage = stage;
    const path = stage.toLowerCase().replace(/\s+/g, '');
    const base = '/crm/leads/';

    // Accounts, Contacts and Opportunities now have canonical flat paths directly under
    // /crm/ too (see app-routing.module.ts, same shell + component, shorter URL) — the nav
    // bar uses those so the address bar matches what the tab says.
    switch (path) {
      case 'leads':
        this.router.navigateByUrl('/crm/leads');
        break;
      case 'contacts':
        this.router.navigateByUrl(base + 'contacts');
        break;
      case 'accounts':
        this.router.navigateByUrl(base + 'accounts');
        break;
      case 'opportunities':
        this.router.navigateByUrl(base + 'opportunities');
        break;

      // Price Books and Products keep navigating within the shell (their /crm/leads/*
      // pages), rather than the flat /crm/price-books and /crm/products routes — those
      // flat routes render standalone, without this nav bar, so jumping the tab there
      // would strand the user outside the shell with no way back via the tab strip.
      case 'pricebooks':
        this.router.navigateByUrl(base + 'price-books');
        break;

      case 'products':
        this.router.navigateByUrl(base + 'products');
        break;

      case 'calendar':
        this.router.navigateByUrl(base + 'calendar');
        break;
      case 'analytics':
        this.router.navigateByUrl(base + 'analytics');
        break;

      default:
        this.router.navigateByUrl(base + path);
        break;
    }
  }

  isCompleted(stage: string): boolean {
    const currentIndex = this.pipelineStages.indexOf(this.selectedStatus);
    const stageIndex = this.pipelineStages.indexOf(stage);
    return stageIndex < currentIndex;
  }

syncPipelineFromUrl(url: string) {
  if (url.includes('/home') || this.hidePipeline) return;
  // Contracts, Quotes, Orders, Invoices (and their records) light up Sales Management.
  this.activeSales = activeSalesItem(url);
  this.buildSalesMenu();
  if (this.activeSales) { this.selectedStatus = this.activeSales.label; this.currentStage = this.salesStage; return; }
  
  // 'contacts' also matches the new canonical /crm/contacts path; 'contact-list' still
  // covers the old /crm/leads/contact-list one. The detail pages are named in the singular
  // (contact-detail, account-detail, opportunity-detail), which the plural checks missed, so
  // every record page used to light up the Leads tab.
  if (url.includes('contact-list') || url.includes('contacts') || url.includes('contact-detail')) { this.selectedStatus = 'Contacts'; this.currentStage = 'Contacts'; }
  else if (url.includes('accounts') || url.includes('account-detail'))  { this.selectedStatus = 'Accounts';     this.currentStage = 'Accounts'; }
  else if (url.includes('opportunities') || url.includes('opportunity-detail')) { this.selectedStatus = 'Opportunities'; this.currentStage = 'Opportunities'; }
  else if (url.includes('price-books'))    { this.selectedStatus = 'Price Books';  this.currentStage = 'Price Books'; }
  else if (url.includes('/products') || url.includes('product-leads')) { this.selectedStatus = 'Products'; this.currentStage = 'Products'; }
  else if (url.includes('calendar'))       { this.selectedStatus = 'Calendar';     this.currentStage = 'Calendar'; }
  else if (url.includes('analytics'))      { this.selectedStatus = 'Analytics';    this.currentStage = 'Analytics'; }
  else if (url.includes('campaigns'))      { this.selectedStatus = 'Campaigns';    this.currentStage = 'Campaigns'; }
  else if (url.includes('/queues'))        { this.selectedStatus = 'Queues';       this.currentStage = 'Queues'; }
  else if (url.includes('list'))           { this.selectedStatus = 'Leads';        this.currentStage = 'Leads'; }
  else                                      { this.selectedStatus = 'Leads';        this.currentStage = 'Leads'; }

}
}
