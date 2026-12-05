import { Component } from '@angular/core';
import { NgIf } from '@angular/common';
import { ReactiveFormsModule } from '@angular/forms';
import { RouterLink } from '@angular/router';
import { ButtonModule } from 'primeng/button';
import { CardModule } from 'primeng/card';
import { MessageModule } from 'primeng/message';
import { PasswordModule } from 'primeng/password';
import { PasswordRulesComponent } from '../password-rules.component';
import { SetPasswordPage } from '../set-password-form';

/** /auth/reset-password?userId=&token= (the reset e-mail's link): a new password; every earlier sign-in ends. */
@Component({
    selector: 'app-reset-password',
    standalone: true,
    imports: [NgIf, ReactiveFormsModule, RouterLink, CardModule, PasswordModule, ButtonModule, MessageModule, PasswordRulesComponent],
    templateUrl: '../set-password.component.html',
})
export class ResetPasswordComponent extends SetPasswordPage {
    readonly kind: 'invite' | 'reset' = 'reset';
    readonly title = 'Choose a new password';
    readonly intro = 'Setting a new password signs you out on every device.';
    readonly submitLabel = 'Change password';
    protected readonly invalidTitle = 'InvalidResetToken';
    protected readonly invalidMessage = 'This reset link is invalid, already used or expired. Ask for a new one.';

    protected async send(link: { userId: string; token: string }, password: string): Promise<void> {
        await this.auth.resetPassword(link.userId, link.token, password);
        this.auth.endSession(); // this browser too, if it was signed in
        await this.router.navigate(['/auth/login'], { queryParams: { notice: 'password-reset' } });
    }
}
