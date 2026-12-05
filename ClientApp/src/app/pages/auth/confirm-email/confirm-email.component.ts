import { Component, OnInit, inject } from '@angular/core';
import { NgIf } from '@angular/common';
import { ActivatedRoute, RouterLink } from '@angular/router';
import { ButtonModule } from 'primeng/button';
import { CardModule } from 'primeng/card';
import { MessageModule } from 'primeng/message';
import { ProgressSpinnerModule } from 'primeng/progressspinner';
import { AuthError, AuthService } from '../../../core/service/auth.service';
import { commonAuthError, linkParams } from '../auth-forms';

/** /auth/confirm-email?userId=&token= (the sign-up e-mail's link): confirms the address and activates the workspace. */
@Component({
    selector: 'app-confirm-email',
    standalone: true,
    imports: [NgIf, RouterLink, CardModule, ButtonModule, MessageModule, ProgressSpinnerModule],
    template: `
        <p-card header="Confirm your e-mail" styleClass="auth-card">
          <div *ngIf="state === 'working'" class="text-center" data-test="working">
            <p-progressSpinner styleClass="w-3rem h-3rem" strokeWidth="4" ariaLabel="Confirming"></p-progressSpinner>
            <p>Confirming your address…</p>
          </div>
          <ng-container *ngIf="state === 'done'">
            <p-message severity="success" data-test="done"
              [text]="'Your e-mail address is confirmed and the workspace ' + (slug ? '“' + slug + '” ' : '') + 'is active.'"></p-message>
            <p-button label="Sign in" styleClass="w-100" routerLink="/auth/login" [queryParams]="{ notice: 'email-confirmed' }"></p-button>
          </ng-container>
          <ng-container *ngIf="state === 'error'">
            <p-message severity="error" [text]="error ?? ''" data-test="error"></p-message>
            <div class="auth-links">
              <a *ngIf="retryable" href="" (click)="$event.preventDefault(); confirm()">Try again</a>
              <a routerLink="/auth/login">Go to sign in</a>
            </div>
          </ng-container>
        </p-card>`,
})
export class ConfirmEmailComponent implements OnInit {
    private readonly auth = inject(AuthService);
    private readonly route = inject(ActivatedRoute);

    state: 'working' | 'done' | 'error' = 'working';
    error: string | null = null;
    retryable = false;
    slug: string | null = null;

    ngOnInit(): void {
        void this.confirm();
    }

    async confirm(): Promise<void> {
        const link = linkParams(this.route.snapshot.queryParamMap);
        if (!link) {
            this.fail('This confirmation link is incomplete. Open the link from the e-mail again.', false);
            return;
        }
        this.state = 'working';
        try {
            this.slug = (await this.auth.confirmEmail(link.userId, link.token)).slug ?? null;
            this.state = 'done';
        } catch (error) {
            if (error instanceof AuthError && error.status === 400) {
                this.fail('This confirmation link is invalid or has expired. Sign up again to get a new one.', false);
            } else if (error instanceof AuthError && error.status === 403) {
                this.fail('Your e-mail address is confirmed, but the workspace is suspended. Contact support.', false);
            } else {
                this.fail(commonAuthError(error) ?? 'The address could not be confirmed. Try again.', true);
            }
        }
    }

    private fail(message: string, retryable: boolean): void {
        this.error = message;
        this.retryable = retryable;
        this.state = 'error';
    }
}
