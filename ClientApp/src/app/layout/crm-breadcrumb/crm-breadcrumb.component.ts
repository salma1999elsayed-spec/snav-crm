import { Component, DestroyRef, OnInit, inject } from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { ActivatedRouteSnapshot, NavigationEnd, Router } from '@angular/router';
import { TranslateService } from '@ngx-translate/core';
import { MenuItem, PrimeTemplate } from 'primeng/api';
import { BreadcrumbModule } from 'primeng/breadcrumb';
import { filter, merge } from 'rxjs';

/** Route data keys the breadcrumb reads. */
export const BREADCRUMB_LABEL = 'breadcrumb';
export const BREADCRUMB_KEY = 'breadcrumbKey';

/** Classes on each step's <li>, and on the last one (the current page); styles.scss styles them. */
export const STEP_CLASS = 'crm-breadcrumb-step';
export const CURRENT_CLASS = 'crm-breadcrumb-current';

/** One step of the trail: its text and the URL of the route it stands for. */
export interface BreadcrumbStep {
    label: string;
    url: string;
}

/**
 * The trail of the current page: one step per route of the primary outlet that adds URL segments and has a label.
 * A route's label is `data.breadcrumbKey` translated (when the route opts into translation), otherwise
 * `data.breadcrumb` as written (a resolver may set it, e.g. "Call Details"). Routes without a label (such as /crm or
 * /crm/leads) add their segments to the URL but no step.
 */
export function breadcrumbTrail(root: ActivatedRouteSnapshot, translate?: (key: string) => string): BreadcrumbStep[] {
    const steps: BreadcrumbStep[] = [];
    let url = '';
    for (let route: ActivatedRouteSnapshot | null = root.firstChild; route; route = route.firstChild) {
        const path = route.url.map(segment => segment.path).join('/');
        if (!path) { continue; }
        url += `/${path}`;
        const label = labelOf(route, translate);
        if (label) { steps.push({ label, url }); }
    }
    return steps;
}

function labelOf(route: ActivatedRouteSnapshot, translate?: (key: string) => string): string | null {
    const key = route.data[BREADCRUMB_KEY];
    if (typeof key === 'string' && key.trim()) {
        return translate ? translate(key) : key;
    }
    const label = route.data[BREADCRUMB_LABEL];
    return typeof label === 'string' && label.trim() ? label.trim() : null;
}

/**
 * The shell's breadcrumb bar (default layout, staff pages only): a home link and the trail of the current page
 * (breadcrumbTrail), rebuilt after every navigation and when the language changes. The last step is the current page.
 * Styled in styles.scss (`crm-breadcrumb`).
 */
@Component({
    selector: 'crm-breadcrumb',
    standalone: true,
    imports: [BreadcrumbModule, PrimeTemplate],
    template: `
        <p-breadcrumb [model]="items.length ? items : undefined" [home]="home" homeAriaLabel="Home">
            <ng-template pTemplate="separator"><i class="pi pi-chevron-right" aria-hidden="true"></i></ng-template>
        </p-breadcrumb>
    `,
})
export class CrmBreadcrumbComponent implements OnInit {
    private readonly router = inject(Router);
    private readonly translate = inject(TranslateService);
    private readonly destroyRef = inject(DestroyRef);

    readonly home: MenuItem = { icon: 'pi pi-th-large', routerLink: '/', title: 'Home' };
    items: MenuItem[] = [];

    ngOnInit(): void {
        this.build();
        merge(this.router.events.pipe(filter(event => event instanceof NavigationEnd)), this.translate.onLangChange)
            .pipe(takeUntilDestroyed(this.destroyRef))
            .subscribe(() => this.build());
    }

    private build(): void {
        const trail = breadcrumbTrail(this.router.routerState.snapshot.root, key => this.translate.instant(key));
        this.items = trail.map((step, index) => ({
            label: step.label,
            routerLink: step.url,
            styleClass: index === trail.length - 1 ? `${STEP_CLASS} ${CURRENT_CLASS}` : STEP_CLASS,
        }));
    }
}
