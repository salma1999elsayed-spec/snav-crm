import { Component, inject } from '@angular/core';
import { NgFor, NgIf } from '@angular/common';
import { HttpErrorResponse } from '@angular/common/http';
import { FormBuilder, ReactiveFormsModule, Validators } from '@angular/forms';
import { Router, RouterLink } from '@angular/router';
import { firstValueFrom } from 'rxjs';
import { ButtonModule } from 'primeng/button';
import { CardModule } from 'primeng/card';
import { InputTextModule } from 'primeng/inputtext';
import { InputTextareaModule } from 'primeng/inputtextarea';
import { MessageModule } from 'primeng/message';
import { SelectButtonModule } from 'primeng/selectbutton';
import { AuthError } from '../../../core/service/auth.service';
import { applyServerErrors, fieldError } from '../../auth/auth-forms';
import { PORTAL_PRIORITIES, PortalPriority, PortalService, portalErrorMessage } from '../portal.service';

/** /portal/cases/new: a support request (POST cases), then its page. Same limits as the API: subject 200, description 4000. */
@Component({
    selector: 'app-portal-new-case',
    standalone: true,
    imports: [NgIf, NgFor, ReactiveFormsModule, RouterLink, ButtonModule, CardModule, InputTextModule, InputTextareaModule, MessageModule, SelectButtonModule],
    template: `
        <a routerLink="/portal/cases" class="portal-back"><i class="pi pi-arrow-left" aria-hidden="true"></i> My cases</a>
        <h1>New support request</h1>
        <p-card>
          <p-message *ngIf="error" severity="error" [text]="error" data-test="error"></p-message>
          <form [formGroup]="form" (ngSubmit)="submit()" novalidate class="portal-form">
            <div class="field">
              <label for="subject">Subject</label>
              <input pInputText id="subject" formControlName="subject" maxlength="200" placeholder="A short summary" />
              <small class="p-error" *ngIf="form.controls.subject.touched && form.controls.subject.invalid" data-test="subject-error">
                {{ fieldError(form.controls.subject, 'A subject') }}</small>
            </div>
            <div class="field">
              <label for="description">Description <span class="hint">(optional)</span></label>
              <textarea pInputTextarea id="description" formControlName="description" rows="7" maxlength="4000"
                placeholder="What happened, what you expected, and anything that helps us reproduce it"></textarea>
              <span class="hint">{{ form.controls.description.value.length }} / 4000</span>
              <small class="p-error" *ngIf="form.controls.description.touched && form.controls.description.invalid" data-test="description-error">
                {{ fieldError(form.controls.description, 'The description') }}</small>
            </div>
            <div class="field">
              <label id="priority-label">Priority</label>
              <p-selectButton [options]="priorities" formControlName="priority" ariaLabelledBy="priority-label" data-test="priority"></p-selectButton>
              <small class="p-error" *ngIf="form.controls.priority.invalid" data-test="priority-error">
                {{ fieldError(form.controls.priority, 'Priority') }}</small>
            </div>
            <div class="portal-actions">
              <p-button type="submit" label="Send request" icon="pi pi-send" [loading]="busy" [disabled]="busy" data-test="submit"></p-button>
              <p-button label="Cancel" [text]="true" routerLink="/portal/cases"></p-button>
            </div>
          </form>
        </p-card>`,
    styles: [`
        .portal-back { display: inline-flex; gap: .4rem; align-items: center; margin-bottom: 1rem; text-decoration: none; }
        .portal-form .field { display: flex; flex-direction: column; gap: .35rem; margin-bottom: 1.1rem; }
        .portal-form label { font-weight: 600; }
        .portal-form .hint { font-size: .8rem; color: var(--text-color-secondary, var(--brand-text-secondary)); font-weight: normal; }
        .portal-form input, .portal-form textarea { width: 100%; }
        .portal-actions { display: flex; gap: .5rem; }
        :host ::ng-deep .p-message { width: 100%; justify-content: flex-start; margin-bottom: 1rem; }
    `],
})
export class PortalNewCaseComponent {
    private readonly portal = inject(PortalService);
    private readonly router = inject(Router);

    readonly priorities = PORTAL_PRIORITIES.map(p => ({ label: p, value: p }));
    readonly form = inject(FormBuilder).nonNullable.group({
        subject: ['', [Validators.required, Validators.maxLength(200), Validators.pattern(/\S/)]],
        description: ['', [Validators.maxLength(4000)]],
        priority: ['Medium' as PortalPriority, Validators.required],
    });
    readonly fieldError = fieldError;
    busy = false;
    error: string | null = null;

    async submit(): Promise<void> {
        if (this.busy) { return; }
        if (this.form.invalid) {
            this.form.markAllAsTouched();
            return;
        }
        this.busy = true;
        this.error = null;
        try {
            const created = await firstValueFrom(this.portal.openCase(this.form.getRawValue()));
            await this.router.navigate(['/portal/cases', created.id], { queryParams: { created: 1 } });
        } catch (error) {
            const errors = error instanceof HttpErrorResponse && error.status === 400 ? error.error?.errors : null;
            if (errors && typeof errors === 'object') {
                const general = applyServerErrors(this.form, new AuthError(400, null, null, errors, null));
                this.error = general.length ? general.join(' ') : null;
            } else {
                this.error = portalErrorMessage(error, 'your request').replace('while loading', 'while sending');
            }
        } finally {
            this.busy = false;
        }
    }
}
