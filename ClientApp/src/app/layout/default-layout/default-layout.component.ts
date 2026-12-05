import { Tab } from './../../core/model/tab.model';
import { Component, DestroyRef, inject } from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { Location } from '@angular/common';
import { ActivatedRoute, NavigationEnd, Router } from '@angular/router';
import { filter } from 'rxjs';
import { TabsService } from 'src/app/core/service/tabs.service';

/** The signed-out pages (/auth/*) cover the window: no header (user menu, notifications) or sidebar behind them. */
export function isAuthPage(url: string): boolean {
  return /^\/auth(\/|\?|#|$)/.test(url);
}

/** The customer portal (/portal/*) has its own header and navigation (PortalLayoutComponent). */
export function isPortalPage(url: string): boolean {
  return /^\/portal(\/|\?|#|$)/.test(url);
}

/** Pages that bring their own frame, so the staff header, sidebar and breadcrumb are not rendered behind them. */
export function hidesStaffShell(url: string): boolean {
  return isAuthPage(url) || isPortalPage(url);
}

@Component({
  selector: 'app-default-layout',
  templateUrl: './default-layout.component.html',
  styleUrls: ['./default-layout.component.scss']
})
export class DefaultLayoutComponent {
  showSidebar = true;
  tabs: Tab[] = []
  /**
   * On /auth and /portal pages the staff header, sidebar and breadcrumb are not rendered (so nothing behind them
   * calls the staff API, which a portal token may not use); the router outlet stays where it is, so no page is ever
   * created twice. Read from the address bar at start (before the first navigation ends), then from each navigation.
   */
  authPage = hidesStaffShell(inject(Location).path());

  constructor(private route: ActivatedRoute, private tabService: TabsService){
    inject(Router).events.pipe(
      filter((event): event is NavigationEnd => event instanceof NavigationEnd),
      takeUntilDestroyed(inject(DestroyRef)),
    ).subscribe(event => this.authPage = hidesStaffShell(event.urlAfterRedirects));
    route.data.subscribe((res)=>{
      this.showSidebar = res['showSidebar'] ?? true;
    });
    const currentTabs: Tab[] = this.route.children.map((childRoute,index)=>{
      return {
        title: '',
        outlet: childRoute.outlet,
        path: '',
        active: childRoute.outlet === 'primary',
        index: index
      }
    });
    this.tabService.initTabs(currentTabs);
    tabService.tab$.subscribe(tabs=>this.tabs = tabs);
  }
  activeIndex = 0;
}
