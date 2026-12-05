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

/** /auth/accept-invite?userId=&token= (the portal invitation's link): the invited contact sets their first password. */
@Component({
    selector: 'app-accept-invite',
    standalone: true,
    imports: [NgIf, ReactiveFormsModule, RouterLink, CardModule, PasswordModule, ButtonModule, MessageModule, PasswordRulesComponent],
    templateUrl: '../set-password.component.html',
})
export class AcceptInviteComponent extends SetPasswordPage {
    readonly kind: 'invite' | 'reset' = 'invite';
    readonly title = 'Set up your portal access';
    readonly intro = 'Choose a password for the customer portal. You sign in with it and the e-mail address the invitation was sent to.';
    readonly submitLabel = 'Set password';
    protected readonly invalidTitle = 'InvalidInvitation';
    protected readonly invalidMessage = 'This invitation link is invalid, already used or expired. Ask your contact at the company to invite you again.';

    protected async send(link: { userId: string; token: string }, password: string): Promise<void> {
        const result = await this.auth.acceptInvite(link.userId, link.token, password);
        await this.router.navigate(['/auth/login'], { queryParams: { notice: 'password-set', email: result.email } });
    }
}
