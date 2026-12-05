import { Component, OnInit, inject } from '@angular/core';
import { NgIf } from '@angular/common';
import { CardModule } from 'primeng/card';
import { MessageModule } from 'primeng/message';
import { SkeletonModule } from 'primeng/skeleton';
import { PortalProfile, PortalService, portalErrorMessage } from '../portal.service';

/** /portal/profile: the signed-in contact and their company, as the CRM has them. */
@Component({
    selector: 'app-portal-profile',
    standalone: true,
    imports: [NgIf, CardModule, MessageModule, SkeletonModule],
    template: `
        <h1>My profile</h1>
        <p-message *ngIf="error" severity="error" [text]="error" data-test="error"></p-message>
        <p-skeleton *ngIf="!profile && !error" height="10rem" data-test="loading"></p-skeleton>
        <div *ngIf="profile" class="portal-profile-grid">
          <p-card header="Contact" data-test="contact">
            <dl class="portal-dl">
              <dt>Name</dt><dd data-test="contact-name">{{ profile.contact.fullName || '—' }}</dd>
              <dt>Title</dt><dd>{{ profile.contact.title || '—' }}</dd>
              <dt>E-mail</dt><dd data-test="contact-email">{{ profile.contact.email || '—' }}</dd>
              <dt>Phone</dt><dd>{{ profile.contact.phone || '—' }}</dd>
              <dt>Mobile</dt><dd>{{ profile.contact.mobile || '—' }}</dd>
            </dl>
          </p-card>
          <p-card header="Company" data-test="account">
            <dl class="portal-dl" *ngIf="profile.account; else noAccount">
              <dt>Name</dt><dd data-test="account-name">{{ profile.account.name || '—' }}</dd>
              <dt>E-mail</dt><dd>{{ profile.account.email || '—' }}</dd>
              <dt>Phone</dt><dd>{{ profile.account.phone || '—' }}</dd>
              <dt>Website</dt><dd>{{ profile.account.url || '—' }}</dd>
              <dt>Billing address</dt><dd data-test="account-address">{{ address || '—' }}</dd>
            </dl>
            <ng-template #noAccount><p data-test="no-account">Your contact is not linked to a company.</p></ng-template>
          </p-card>
        </div>
        <p class="portal-note">To change these details, contact your account manager.</p>`,
    styles: [`
        .portal-profile-grid { display: grid; grid-template-columns: repeat(auto-fit, minmax(280px, 1fr)); gap: 1rem; }
        .portal-dl { display: grid; grid-template-columns: max-content 1fr; gap: .5rem 1rem; margin: 0; }
        .portal-dl dt { font-weight: 600; color: var(--text-color-secondary, var(--brand-text-secondary)); }
        .portal-dl dd { margin: 0; word-break: break-word; }
        .portal-note { margin-top: 1rem; font-size: .875rem; color: var(--text-color-secondary, var(--brand-text-secondary)); }
    `],
})
export class PortalProfileComponent implements OnInit {
    private readonly portal = inject(PortalService);

    profile: PortalProfile | null = null;
    error: string | null = null;

    get address(): string {
        const account = this.profile?.account;
        return account ? [account.billingStreet, account.billingCity, account.billingCountry].filter(Boolean).join(', ') : '';
    }

    ngOnInit(): void {
        this.portal.me().subscribe({
            next: profile => this.profile = profile,
            error: error => this.error = portalErrorMessage(error, 'your profile'),
        });
    }
}
