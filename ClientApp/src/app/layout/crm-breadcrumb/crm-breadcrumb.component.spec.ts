import { Component } from '@angular/core';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { provideNoopAnimations } from '@angular/platform-browser/animations';
import { Router, RouterOutlet, Routes, provideRouter } from '@angular/router';
import { TranslateModule, TranslateService } from '@ngx-translate/core';
import { CrmBreadcrumbComponent, breadcrumbTrail } from './crm-breadcrumb.component';

@Component({ selector: 'test-page', standalone: true, template: 'page' })
class PageComponent { }

@Component({
    standalone: true,
    imports: [CrmBreadcrumbComponent, RouterOutlet],
    template: '<crm-breadcrumb></crm-breadcrumb><router-outlet></router-outlet>',
})
class ShellComponent { }

/** The shape of the CRM routes: /crm and /crm/leads carry no label; children do, some through a resolver. */
const ROUTES: Routes = [
    { path: '', redirectTo: 'crm', pathMatch: 'full' },
    {
        path: 'crm',
        children: [
            { path: '', redirectTo: 'leads', pathMatch: 'full' },
            {
                path: 'leads',
                children: [
                    { path: '', component: PageComponent, data: { breadcrumb: 'Leads' } }, // adds no segment: no step
                    { path: 'marketing', component: PageComponent, data: { breadcrumb: 'Marketing' } },
                    { path: 'detail/:id', component: PageComponent, data: { breadcrumb: 'Lead' } },
                ],
            },
            {
                path: 'activities',
                data: { breadcrumb: 'Activities' },
                children: [
                    { path: '', component: PageComponent },
                    { path: 'add', component: PageComponent, data: { breadcrumb: 'Add Activities' } },
                    { path: 'tasks/:id', component: PageComponent, data: { breadcrumb: 'Activity Details' }, resolve: { breadcrumb: () => 'Call Details' } },
                ],
            },
            { path: 'settings', component: PageComponent, data: { breadcrumbKey: 'menu.settings' } },
            { path: 'blank', component: PageComponent, data: { breadcrumb: '   ' } },
        ],
    },
];

describe('CrmBreadcrumbComponent (shell breadcrumb)', () => {
    let fixture: ComponentFixture<ShellComponent>;
    let router: Router;
    let translate: TranslateService;

    beforeEach(() => {
        TestBed.configureTestingModule({
            imports: [ShellComponent, TranslateModule.forRoot()],
            providers: [provideRouter(ROUTES), provideNoopAnimations()],
        });
        router = TestBed.inject(Router);
        translate = TestBed.inject(TranslateService);
        translate.setTranslation('en', { 'menu.settings': 'Settings', Marketing: 'Marketing (translated)' });
        translate.setTranslation('ar', { 'menu.settings': 'الإعدادات', Marketing: 'التسويق' });
        translate.use('en');
        fixture = TestBed.createComponent(ShellComponent);
        fixture.detectChanges();
    });

    const go = async (url: string) => {
        await fixture.ngZone!.run(() => router.navigateByUrl(url));
        fixture.detectChanges();
        await fixture.whenStable();
        fixture.detectChanges();
    };
    const element = () => fixture.nativeElement as HTMLElement;
    const steps = () => Array.from(element().querySelectorAll('crm-breadcrumb li[data-pc-section=menuitem]'))
        .map(li => ({ label: li.textContent!.trim(), href: li.querySelector('a')?.getAttribute('href') ?? null }));
    const separators = () => element().querySelectorAll('crm-breadcrumb li.p-menuitem-separator').length;
    const current = () => Array.from(element().querySelectorAll('crm-breadcrumb li.crm-breadcrumb-current')).map(li => li.textContent!.trim());

    it('starts with a home link to "/"', async () => {
        await go('/crm/leads/marketing');
        const home = element().querySelector('crm-breadcrumb li[data-pc-section=home] a')!;
        expect(home.getAttribute('href')).toBe('/');
        expect(home.querySelector('.pi-th-large')).not.toBeNull();
        expect(home.getAttribute('aria-label')).toBe('Home');
    });

    it('shows one step per labelled route, skipping /crm and /crm/leads, with each step\'s own URL', async () => {
        await go('/crm/leads/marketing');
        expect(steps()).toEqual([{ label: 'Marketing', href: '/crm/leads/marketing' }]);
        expect(separators()).toBe(1);

        await go('/crm/activities/add');
        expect(steps()).toEqual([
            { label: 'Activities', href: '/crm/activities' },
            { label: 'Add Activities', href: '/crm/activities/add' },
        ]);
        expect(separators()).toBe(2);
        expect(element().querySelectorAll('crm-breadcrumb .p-menuitem-separator .pi-chevron-right').length).toBe(2);
        expect(current()).toEqual(['Add Activities']); // only the last step is the current page
        expect(element().querySelectorAll('crm-breadcrumb li.crm-breadcrumb-step').length).toBe(2);
    });

    it('follows redirects and route parameters', async () => {
        await go('/crm');
        expect(router.url).toBe('/crm/leads');
        expect(steps()).toEqual([]);
        expect(separators()).toBe(0); // home alone, no dangling chevron
        expect(current()).toEqual([]);

        await go('/crm/leads/detail/42');
        expect(steps()).toEqual([{ label: 'Lead', href: '/crm/leads/detail/42' }]);
    });

    it('uses a label a resolver sets (e.g. "Call Details" for a call)', async () => {
        await go('/crm/activities/tasks/7');
        expect(steps().map(s => s.label)).toEqual(['Activities', 'Call Details']);
    });

    it('translates a breadcrumbKey, also when the language changes, but shows plain labels as written', async () => {
        await go('/crm/settings');
        expect(steps()).toEqual([{ label: 'Settings', href: '/crm/settings' }]);

        await fixture.ngZone!.run(() => translate.use('ar'));
        fixture.detectChanges();
        expect(steps().map(s => s.label)).toEqual(['الإعدادات']);

        await go('/crm/leads/marketing'); // "Marketing" is a plain label, even though a key of that name exists
        expect(steps().map(s => s.label)).toEqual(['Marketing']);
    });

    it('ignores blank labels', async () => {
        await go('/crm/blank');
        expect(steps()).toEqual([]);
    });

    it('builds the trail from the route snapshot (breadcrumbTrail)', async () => {
        await go('/crm/activities/add');
        const trail = breadcrumbTrail(router.routerState.snapshot.root, key => `t(${key})`);
        expect(trail).toEqual([
            { label: 'Activities', url: '/crm/activities' },
            { label: 'Add Activities', url: '/crm/activities/add' },
        ]);
        await go('/crm/settings');
        expect(breadcrumbTrail(router.routerState.snapshot.root, key => `t(${key})`)).toEqual([{ label: 't(menu.settings)', url: '/crm/settings' }]);
        expect(breadcrumbTrail(router.routerState.snapshot.root)).toEqual([{ label: 'menu.settings', url: '/crm/settings' }]);
    });
});
