import { Component, DestroyRef, OnInit, inject } from '@angular/core';
import { NgFor } from '@angular/common';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { Router, RouterLink, RouterLinkActive, RouterOutlet } from '@angular/router';
import { ButtonModule } from 'primeng/button';
import { AuthService } from '../../core/service/auth.service';
import { PortalService } from './portal.service';

/**
 * The customer portal's frame: its own header and navigation over the whole window, nothing of the staff CRM
 * (whose header and sidebar DefaultLayoutComponent does not render on /portal).
 */
@Component({
    selector: 'app-portal-layout',
    standalone: true,
    imports: [NgFor, RouterOutlet, RouterLink, RouterLinkActive, ButtonModule],
    template: `
        <div class="portal-shell">
          <header class="portal-header">
            <div class="portal-header-inner">
              <a class="portal-brand" routerLink="/portal"><i class="pi pi-briefcase" aria-hidden="true"></i> Customer portal</a>
              <nav class="portal-nav" aria-label="Portal">
                <a *ngFor="let item of nav" [routerLink]="item.link" routerLinkActive="active" [attr.data-test]="'nav-' + item.id">
                  <i class="pi" [class]="'pi ' + item.icon" aria-hidden="true"></i><span>{{ item.label }}</span>
                </a>
              </nav>
              <div class="portal-user">
                <div class="portal-user-text">
                  <span class="portal-user-name" data-test="portal-user-name">{{ name }}</span>
                  <span class="portal-user-email" data-test="portal-user-email">{{ email }}</span>
                </div>
                <p-button label="Log out" icon="pi pi-sign-out" [text]="true" [loading]="loggingOut"
                  (onClick)="logOut()" data-test="portal-logout"></p-button>
              </div>
            </div>
          </header>
          <main class="portal-main"><router-outlet></router-outlet></main>
        </div>`,
    styles: [`
        .portal-shell { position: fixed; inset: 0; z-index: 1100; overflow-y: auto; background: var(--surface-ground, #f4f6fa); }
        .portal-header { background: var(--surface-card, #fff); border-bottom: 1px solid var(--surface-border, var(--brand-border)); position: sticky; top: 0; z-index: 1; }
        .portal-header-inner { max-width: 1100px; margin: 0 auto; padding: .75rem 1rem; display: flex; align-items: center; gap: 1.5rem; flex-wrap: wrap; }
        .portal-brand { font-weight: 700; font-size: 1.15rem; color: var(--primary-color, var(--brand-primary)); text-decoration: none; display: flex; gap: .5rem; align-items: center; }
        .portal-nav { display: flex; gap: .25rem; flex: 1; flex-wrap: wrap; }
        .portal-nav a { display: flex; align-items: center; gap: .4rem; padding: .5rem .75rem; border-radius: 6px; color: var(--text-color, var(--brand-text-secondary)); text-decoration: none; }
        .portal-nav a.active, .portal-nav a:hover { background: var(--highlight-bg, var(--brand-secondary-tint)); color: var(--primary-color, var(--brand-primary)); }
        .portal-user { display: flex; align-items: center; gap: .5rem; }
        .portal-user-text { display: flex; flex-direction: column; text-align: right; line-height: 1.2; }
        .portal-user-name { font-weight: 600; }
        .portal-user-email { font-size: .8rem; color: var(--text-color-secondary, var(--brand-text-secondary)); }
        .portal-main { max-width: 1100px; margin: 0 auto; padding: 1.5rem 1rem 3rem; }
        :host ::ng-deep .portal-main h1 { font-size: 1.5rem; margin: 0 0 1rem; }
    `],
})
export class PortalLayoutComponent implements OnInit {
    private readonly auth = inject(AuthService);
    private readonly portal = inject(PortalService);
    private readonly router = inject(Router);
    private readonly destroyRef = inject(DestroyRef);

    readonly nav = [
        { id: 'cases', label: 'My cases', icon: 'pi-inbox', link: '/portal/cases' },
        { id: 'invoices', label: 'My invoices', icon: 'pi-file', link: '/portal/invoices' },
        { id: 'profile', label: 'My profile', icon: 'pi-user', link: '/portal/profile' },
    ];

    name = '';
    email = '';
    loggingOut = false;

    ngOnInit(): void {
        const session = this.auth.session;
        this.name = session?.name ?? '';
        this.email = session?.email ?? '';
        // Invited contacts have no display name in their token: show their contact's name.
        this.portal.me().pipe(takeUntilDestroyed(this.destroyRef)).subscribe({
            next: profile => {
                this.name = profile.contact.fullName || this.name || this.email;
                this.email = profile.contact.email || this.email;
            },
            error: () => { this.name = this.name || this.email; },
        });
    }

    async logOut(): Promise<void> {
        if (this.loggingOut) { return; }
        this.loggingOut = true;
        try {
            await this.auth.logout();
            this.portal.reset();
            await this.router.navigate(['/auth/login']);
        } finally {
            this.loggingOut = false;
        }
    }
}
