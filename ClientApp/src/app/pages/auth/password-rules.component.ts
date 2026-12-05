import { Component, Input } from '@angular/core';
import { NgFor } from '@angular/common';
import { PASSWORD_RULES } from './auth-forms';

/** The password rules, each ticked once the typed password meets it. */
@Component({
    selector: 'app-password-rules',
    standalone: true,
    imports: [NgFor],
    template: `
        <ul class="password-rules" aria-label="Password rules">
            <li *ngFor="let rule of rules" [class.met]="rule.test(value || '')" [attr.data-rule]="rule.id">
                <i class="pi" [class.pi-check-circle]="rule.test(value || '')" [class.pi-circle]="!rule.test(value || '')" aria-hidden="true"></i>
                {{ rule.label }}
            </li>
        </ul>`,
    styles: [`
        .password-rules { list-style: none; padding: 0; margin: .5rem 0 0; font-size: .85rem; color: var(--text-color-secondary, var(--brand-text-secondary)); }
        .password-rules li { display: flex; align-items: center; gap: .4rem; line-height: 1.6; }
        .password-rules li.met { color: var(--green-600, #198754); }
    `],
})
export class PasswordRulesComponent {
    @Input() value: string | null | undefined = '';
    readonly rules = PASSWORD_RULES;
}
