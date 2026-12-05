import { Component, inject } from '@angular/core';
import { NgIf } from '@angular/common';
import { FormBuilder, ReactiveFormsModule, Validators } from '@angular/forms';
import { RouterLink } from '@angular/router';
import { ButtonModule } from 'primeng/button';
import { CardModule } from 'primeng/card';
import { InputTextModule } from 'primeng/inputtext';
import { MessageModule } from 'primeng/message';
import { AuthService } from '../../../core/service/auth.service';
import { commonAuthError, fieldError } from '../auth-forms';

/**
 * /auth/forgot-password: asks for a reset link. The answer is the same whether or not the address has an account
 * (the API always says 202), so the page never tells either.
 */
@Component({
    selector: 'app-forgot-password',
    standalone: true,
    imports: [NgIf, ReactiveFormsModule, RouterLink, CardModule, InputTextModule, ButtonModule, MessageModule],
    template: `
        <p-card [header]="sentTo ? 'Check your e-mail' : 'Reset your password'" styleClass="auth-card">
          <ng-container *ngIf="sentTo; else askForm">
            <p-message severity="success" data-test="sent"
              [text]="'If ' + sentTo + ' has an account, we sent it a link to choose a new password. The link works once, for 60 minutes.'"></p-message>
            <div class="auth-links"><a routerLink="/auth/login">Back to sign in</a></div>
          </ng-container>
          <ng-template #askForm>
            <p class="hint">Enter the e-mail address you sign in with.</p>
            <p-message *ngIf="error" severity="error" [text]="error" data-test="error"></p-message>
            <form [formGroup]="form" (ngSubmit)="submit()" novalidate>
              <div class="field">
                <label for="email">E-mail</label>
                <input pInputText id="email" type="email" formControlName="email" autocomplete="username" />
                <small class="p-error" *ngIf="form.controls.email.touched && form.controls.email.invalid">
                  {{ fieldError(form.controls.email, 'E-mail') }}</small>
              </div>
              <p-button type="submit" label="Send reset link" styleClass="w-100" [loading]="busy" [disabled]="busy" data-test="submit"></p-button>
            </form>
            <div class="auth-links"><a routerLink="/auth/login">Back to sign in</a></div>
          </ng-template>
        </p-card>`,
})
export class ForgotPasswordComponent {
    private readonly auth = inject(AuthService);

    readonly form = inject(FormBuilder).nonNullable.group({
        email: ['', [Validators.required, Validators.email, Validators.maxLength(256)]],
    });
    readonly fieldError = fieldError;
    busy = false;
    error: string | null = null;
    sentTo: string | null = null;

    async submit(): Promise<void> {
        if (this.busy) { return; }
        if (this.form.invalid) {
            this.form.markAllAsTouched();
            return;
        }
        this.busy = true;
        this.error = null;
        const email = this.form.controls.email.value.trim();
        try {
            await this.auth.forgotPassword(email);
            this.sentTo = email;
        } catch (error) {
            this.error = commonAuthError(error) ?? 'The request could not be sent. Try again.';
        } finally {
            this.busy = false;
        }
    }
}
