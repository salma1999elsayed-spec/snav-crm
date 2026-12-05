import { ComponentFixture, TestBed, waitForAsync } from '@angular/core/testing';
import { provideHttpClient } from '@angular/common/http';
import { provideHttpClientTesting } from '@angular/common/http/testing';
import { provideNoopAnimations } from '@angular/platform-browser/animations';
import { provideRouter } from '@angular/router';
import { ConfirmationService, MessageService } from 'primeng/api';
import { of } from 'rxjs';
import { provideAllPermissions } from '../permission/permission.testing';
import { RouterModule } from '@angular/router';

import { LeadsComponent } from './leads.component';
import { PermissionService } from '../permission/permission.service';

describe('LeadsComponent', () => {
  let component: LeadsComponent;
  let fixture: ComponentFixture<LeadsComponent>;
  // The tests grant every permission.

  beforeEach(waitForAsync(() => {
    TestBed.configureTestingModule({
      // LeadsComponent is standalone; RouterModule supplies its <router-outlet>.
      imports: [LeadsComponent, RouterModule],
      providers: [
        provideHttpClient(),
        provideHttpClientTesting(),
        provideNoopAnimations(),
        provideRouter([]),
        MessageService,
        ConfirmationService,
        provideAllPermissions(),
      ],
    }).compileComponents();
  }));

  beforeEach(() => {
    fixture = TestBed.createComponent(LeadsComponent);
    component = fixture.componentInstance;
    fixture.detectChanges();
  });

  it('should create', () => {
    expect(component).toBeTruthy();
  });

  /**
   * The tab row must not be a scroll container. Setting overflow-x alone makes the browser
   * compute overflow-y from `visible` to `auto`, and .path-step carries a -1px bottom margin so
   * its underline sits over the bar's rule — which made the content one pixel taller than the
   * box and produced a 1px vertical scrollbar. The shell paints scrollbar thumbs #1b1b5c with a
   * 10px radius, so that pixel rendered as a dark navy pill parked between the last tab and
   * Campaigns.
   */
  describe('Sales Management', () => {
    it('groups Contracts, Quotes, Orders and Invoices in one menu after Opportunities', async () => {
      await (component as any).loadSalesItems();
      fixture.detectChanges();
      expect(component.salesMenuItems.map(i => i.label)).toEqual(['Contracts', 'Quotes', 'Orders', 'Invoices']);
      expect(component.salesMenuItems.map(i => i.routerLink[0])).toEqual(['/crm/leads/contracts', '/crm/quotes', '/crm/orders', '/crm/invoices']);
      const labels = Array.from(fixture.nativeElement.querySelectorAll('.sf-path-tabs .step-label') as NodeListOf<HTMLElement>)
        .map(e => e.textContent!.trim());
      expect(labels.indexOf('Sales Management')).toBe(labels.indexOf('Opportunities') + 1);
    });

    it('shows only the items the user may see, and no menu when none', async () => {
      const permissions = TestBed.inject(PermissionService);
      const spy = spyOn(permissions, 'hasPermission').and.callFake(async (key: string) => key === 'CRM.Quotes.Get' || key === 'CRM.Invoices.Get');
      await (component as any).loadSalesItems();
      expect(component.salesMenuItems.map(i => i.label)).toEqual(['Quotes', 'Invoices']);

      spy.and.callFake(async () => false);
      await (component as any).loadSalesItems();
      fixture.detectChanges();
      expect(fixture.nativeElement.querySelector('.sales-menu-tab')).toBeNull();
    });

    it('lights up on any Sales Management list or record, and names the open one', async () => {
      await (component as any).loadSalesItems();
      component.syncPipelineFromUrl('/crm/quotes/00000000-0000-4000-8000-000000000001');
      fixture.detectChanges();
      expect(component.currentStage).toBe('Sales Management');
      expect(component.activeSales?.label).toBe('Quotes');
      expect(component.salesMenuItems.find(i => i.label === 'Quotes')?.styleClass).toBe('crm-sales-menu-active');
      const tab = fixture.nativeElement.querySelector('.sales-menu-tab') as HTMLElement;
      expect(tab.classList).toContain('active');
      expect(tab.textContent).toContain('Sales Management · Quotes');

      component.syncPipelineFromUrl('/crm/leads/contracts?account=a1');
      expect(component.activeSales?.label).toBe('Contracts');

      component.syncPipelineFromUrl('/crm/leads/accounts');
      expect(component.currentStage).toBe('Accounts');
      expect(component.activeSales).toBeNull();
    });
  });

  it('scrolls the tab row sideways with ‹ › and shows no scrollbar the shell could paint', () => {
    const tabs = fixture.nativeElement.querySelector('.sf-path-tabs') as HTMLElement;
    expect(tabs).withContext('the tab row should render by default').toBeTruthy();

    const style = getComputedStyle(tabs);
    expect(style.overflowX).toBe('auto');
    expect(style.overflowY).toBe('hidden');
    expect(style.getPropertyValue('scrollbar-width')).toBe('none');
  });

  it('offers ‹ › only while tabs are out of sight on that side', () => {
    const el = component.tabStrip!.nativeElement;
    el.style.flex = 'none';
    el.style.width = '200px';
    el.scrollLeft = 0;
    component.updateTabScroll();
    expect(component.canScrollLeft).toBeFalse();
    expect(component.canScrollRight).toBeTrue();

    el.style.scrollBehavior = 'auto';
    el.scrollLeft = el.scrollWidth;
    component.updateTabScroll();
    expect(component.canScrollLeft).toBeTrue();
    expect(component.canScrollRight).toBeFalse();
  });
});
