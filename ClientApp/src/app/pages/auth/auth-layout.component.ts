import { Component } from '@angular/core';
import { RouterOutlet } from '@angular/router';

/**
 * The frame of the signed-out pages: a centred column over the whole window. The app shell stays mounted (one
 * router outlet for the whole app) but hides its header and sidebar on /auth pages (DefaultLayoutComponent).
 */
@Component({
    selector: 'app-auth-layout',
    standalone: true,
    imports: [RouterOutlet],
    template: `
        <main class="auth-shell">
            <div class="auth-column">
                <div class="auth-brand"><i class="pi pi-briefcase" aria-hidden="true"></i><span>MyCRM</span></div>
                <router-outlet></router-outlet>
            </div>
        </main>`,
    styles: [`
        .auth-shell { position: fixed; inset: 0; z-index: 1100; overflow-y: auto; display: flex; align-items: flex-start;
            justify-content: center; padding: 6vh 1rem 2rem; background: var(--surface-ground, #f4f6fa); }
        .auth-column { width: 100%; max-width: 440px; }
        .auth-brand { display: flex; align-items: center; justify-content: center; gap: .5rem; margin-bottom: 1.25rem;
            font-size: 1.5rem; font-weight: 700; color: var(--primary-color, var(--brand-primary)); }
        :host ::ng-deep .auth-card .p-card-title { font-size: 1.35rem; }
        :host ::ng-deep .auth-card .field { display: flex; flex-direction: column; gap: .35rem; margin-bottom: 1rem; }
        :host ::ng-deep .auth-card .field label { font-weight: 600; font-size: .9rem; }
        :host ::ng-deep .auth-card .field .hint { font-size: .8rem; color: var(--text-color-secondary, var(--brand-text-secondary)); }
        :host ::ng-deep .auth-card .p-password, :host ::ng-deep .auth-card .p-password input { width: 100%; }
        :host ::ng-deep .auth-card .p-error { font-size: .8rem; }
        :host ::ng-deep .auth-card .p-message { width: 100%; justify-content: flex-start; margin-bottom: 1rem; }
        :host ::ng-deep .auth-card .auth-links { display: flex; justify-content: space-between; gap: 1rem; margin-top: 1rem; font-size: .9rem; flex-wrap: wrap; }
    `],
})
export class AuthLayoutComponent { }
