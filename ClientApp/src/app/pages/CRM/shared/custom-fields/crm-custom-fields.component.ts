import { Component, Input, OnChanges, OnDestroy, SimpleChanges, inject } from '@angular/core';
import { NgFor, NgIf, NgSwitch, NgSwitchCase, NgSwitchDefault, formatDate, formatNumber } from '@angular/common';
import { FormsModule } from '@angular/forms';
import { Subscription } from 'rxjs';
import {
    CUSTOM_FIELD_VALUE_RULES, CustomFieldRecordType, CustomFieldValue, CustomFieldValuesService, CustomFieldView,
    customFieldValuesErrorMessage, fieldErrorsOf,
} from './custom-field-values.service';

/** What an editor holds: text for every type but a checkbox (true / false / not set). */
export type CustomFieldDraft = string | boolean | null;

/** A field's value as its editor starts. */
export function draftOf(field: CustomFieldView): CustomFieldDraft {
    if (field.type === 'Checkbox') { return typeof field.value === 'boolean' ? field.value : null; }
    return field.value == null ? '' : String(field.value);
}

/** A picklist value that is no longer one of the field's options (kept as saved, shown as removed). */
export function isRemovedOption(field: CustomFieldView): boolean {
    return field.type === 'Picklist' && typeof field.value === 'string' && !field.options.includes(field.value);
}

const GUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const DATE = /^(\d{4})-(\d{2})-(\d{2})$/;
const NUMBER = /^[-+]?\d+(?:\.(\d+))?$/;

/**
 * The value to send for an editor, or why it is not valid: the API's rules, checked first. Blank text is "not set"
 * (null). A required field that has a value cannot be cleared; one never set may stay unset (the API's rule).
 */
export function parseDraft(field: CustomFieldView, draft: CustomFieldDraft): { value: CustomFieldValue; error?: string } {
    let value: CustomFieldValue;
    if (field.type === 'Checkbox') {
        value = typeof draft === 'boolean' ? draft : null;
    } else {
        const text = typeof draft === 'string' ? draft.trim() : '';
        if (!text) {
            value = null;
        } else {
            switch (field.type) {
                case 'Text':
                case 'LongText': {
                    const max = field.type === 'Text' ? CUSTOM_FIELD_VALUE_RULES.textMaxLength : CUSTOM_FIELD_VALUE_RULES.longTextMaxLength;
                    if (text.length > max) { return { value: null, error: `At most ${max} characters (${text.length} now).` }; }
                    value = text;
                    break;
                }
                case 'Number': {
                    const match = NUMBER.exec(text);
                    if (!match) { return { value: null, error: 'Enter a number, such as 12 or 12.5.' }; }
                    if ((match[1]?.length ?? 0) > CUSTOM_FIELD_VALUE_RULES.maxDecimals) {
                        return { value: null, error: `At most ${CUSTOM_FIELD_VALUE_RULES.maxDecimals} decimal places.` };
                    }
                    const number = Number(text);
                    if (Math.abs(number) >= CUSTOM_FIELD_VALUE_RULES.maxNumber) {
                        return { value: null, error: 'The number is too large (at most 14 digits before the point).' };
                    }
                    value = number;
                    break;
                }
                case 'Date': {
                    const match = DATE.exec(text);
                    const date = match ? new Date(Date.UTC(+match[1], +match[2] - 1, +match[3])) : null;
                    if (!match || !date || date.getUTCFullYear() !== +match[1] || date.getUTCMonth() !== +match[2] - 1 || date.getUTCDate() !== +match[3]) {
                        return { value: null, error: 'Enter a date as yyyy-mm-dd.' };
                    }
                    value = text;
                    break;
                }
                case 'Picklist':
                    if (!field.options.includes(text) && text !== field.value) {
                        return { value: null, error: `Choose one of: ${field.options.join(', ')}.` };
                    }
                    value = text;
                    break;
                default:
                    value = text;
            }
        }
    }
    if (value === null && field.isRequired && field.value !== null) {
        return { value: null, error: `${field.label} is required and cannot be cleared.` };
    }
    return { value };
}

/** Whether a value differs from the field's saved one. */
export function isChanged(field: CustomFieldView, value: CustomFieldValue): boolean {
    return value !== field.value;
}

/** A saved value as shown: "—" when not set, Yes / No, a date without a time zone shift, a number with grouping. */
export function displayValue(field: CustomFieldView): string {
    const value = field.value;
    if (value === null || value === undefined || value === '') { return '—'; }
    switch (field.type) {
        case 'Checkbox': return value === true ? 'Yes' : 'No';
        case 'Date': return DATE.test(String(value)) ? formatDate(String(value), 'mediumDate', 'en-US', 'UTC') : String(value);
        case 'Number': return typeof value === 'number' ? formatNumber(value, 'en-US', '1.0-4') : String(value);
        default: return String(value);
    }
}

interface Status { severity: 'success' | 'info' | 'error'; text: string }

/**
 * The custom fields of one Lead, Contact, Account or Opportunity: the active fields (an admin's, in their order) with
 * the record's values, and Edit to change them. Only changed fields are sent (null clears). Values are checked as the
 * API checks them before saving, and the API's reasons are shown on the fields it refused. Self-contained: drop it in
 * any card, and hide the card while {@link isHidden} (no active fields, nothing to say).
 */
@Component({
    selector: 'crm-custom-fields',
    standalone: true,
    imports: [NgIf, NgFor, NgSwitch, NgSwitchCase, NgSwitchDefault, FormsModule],
    template: `
        <div class="ccf-head">
          <span class="ccf-title">{{ title }}</span>
          <button type="button" class="ccf-icon-btn" title="Edit custom fields" aria-label="Edit custom fields"
            *ngIf="!editing && !readOnly && fields.length && !loading" (click)="edit()" data-test="cf-edit">
            <i class="pi pi-pencil"></i>
          </button>
        </div>

        <div aria-live="polite">
          <div *ngIf="status" class="ccf-status" [class.ccf-status--error]="status.severity === 'error'"
            [class.ccf-status--ok]="status.severity === 'success'" [attr.role]="status.severity === 'error' ? 'alert' : null"
            data-test="cf-status">{{ status.text }}</div>
        </div>

        <div *ngIf="loading" class="ccf-muted ccf-loading" data-test="cf-loading"><i class="pi pi-spin pi-spinner"></i> Loading custom fields…</div>

        <div *ngIf="!loading && loadError" class="ccf-status ccf-status--error" role="alert" data-test="cf-load-error">
          {{ loadError }} <a href="javascript:void(0)" (click)="load()">Try again</a>
        </div>

        <!-- View -->
        <dl *ngIf="!loading && !loadError && !editing" class="ccf-list" data-test="cf-view">
          <div *ngFor="let f of fields; trackBy: trackByKey" class="ccf-row" [attr.data-key]="f.key">
            <dt [attr.title]="f.helpText || null">{{ f.label }}<span *ngIf="f.isRequired" class="ccf-required" aria-label="required">*</span></dt>
            <dd [class.ccf-muted]="f.value === null" [class.ccf-long]="f.type === 'LongText'" data-test="cf-value">{{ display(f) }}<span
              *ngIf="removed(f)" class="ccf-removed" data-test="cf-removed"> (removed option)</span></dd>
          </div>
        </dl>

        <!-- Edit -->
        <form *ngIf="!loading && !loadError && editing" class="ccf-form" (ngSubmit)="save()" data-test="cf-form" novalidate>
          <div *ngFor="let f of fields; trackBy: trackByKey" class="ccf-field" [attr.data-key]="f.key">
            <ng-container [ngSwitch]="f.type">
              <label *ngSwitchCase="'Checkbox'" class="ccf-check">
                <input type="checkbox" [id]="'ccf-' + f.key" [name]="f.key" [ngModel]="drafts[f.key] === true"
                  (ngModelChange)="drafts[f.key] = $event" [disabled]="saving" />
                {{ f.label }}<span *ngIf="f.isRequired" class="ccf-required">*</span>
              </label>
              <label *ngSwitchDefault [attr.for]="'ccf-' + f.key">{{ f.label }}<span *ngIf="f.isRequired" class="ccf-required">*</span></label>
            </ng-container>
            <ng-container [ngSwitch]="f.type">
              <textarea *ngSwitchCase="'LongText'" class="ccf-input" rows="3" [id]="'ccf-' + f.key" [name]="f.key"
                [(ngModel)]="drafts[f.key]" [maxlength]="rules.longTextMaxLength" [disabled]="saving"></textarea>
              <input *ngSwitchCase="'Number'" class="ccf-input" type="text" inputmode="decimal" [id]="'ccf-' + f.key" [name]="f.key"
                [(ngModel)]="drafts[f.key]" [disabled]="saving" autocomplete="off" />
              <input *ngSwitchCase="'Date'" class="ccf-input" type="date" [id]="'ccf-' + f.key" [name]="f.key"
                [(ngModel)]="drafts[f.key]" [disabled]="saving" />
              <select *ngSwitchCase="'Picklist'" class="ccf-input" [id]="'ccf-' + f.key" [name]="f.key" [(ngModel)]="drafts[f.key]" [disabled]="saving">
                <option value="">— None —</option>
                <option *ngFor="let o of f.options" [value]="o">{{ o }}</option>
                <option *ngIf="removed(f)" [value]="f.value">{{ f.value }} (removed option)</option>
              </select>
              <ng-container *ngSwitchCase="'Checkbox'"></ng-container>
              <input *ngSwitchDefault class="ccf-input" type="text" [id]="'ccf-' + f.key" [name]="f.key" [(ngModel)]="drafts[f.key]"
                [maxlength]="rules.textMaxLength" [disabled]="saving" autocomplete="off" />
            </ng-container>
            <small *ngIf="f.helpText" class="ccf-muted">{{ f.helpText }}</small>
            <small *ngIf="errors[f.key]" class="ccf-error" [attr.data-test]="'cf-error-' + f.key">{{ errors[f.key] }}</small>
          </div>
          <div class="ccf-buttons">
            <button type="button" class="ccf-btn" [disabled]="saving" (click)="cancel()" data-test="cf-cancel">Cancel</button>
            <button type="submit" class="ccf-btn ccf-btn-primary" [disabled]="saving" data-test="cf-save">
              <i *ngIf="saving" class="pi pi-spin pi-spinner"></i> Save
            </button>
          </div>
        </form>
    `,
    styles: [`
        :host { display: block; }
        .ccf-head { display: flex; justify-content: space-between; align-items: center; margin-bottom: .5rem; }
        .ccf-title { font-weight: 700; font-size: .875rem; }
        .ccf-icon-btn { background: none; border: none; color: var(--brand-primary); cursor: pointer; padding: 4px 6px; border-radius: 50%; }
        .ccf-icon-btn:hover { background: var(--brand-primary-tint); }
        .ccf-muted { color: var(--brand-text-secondary); }
        .ccf-loading { font-size: .8125rem; padding: .5rem 0; }
        .ccf-status { font-size: .8125rem; border-radius: 6px; padding: 6px 8px; margin-bottom: .5rem; background: var(--brand-primary-tint); color: var(--brand-primary-hover); }
        .ccf-status--ok { background: #ecfdf3; color: #05603a; }
        .ccf-status--error { background: var(--brand-danger-tint); color: var(--brand-danger); }
        .ccf-list { margin: 0; }
        .ccf-row { display: grid; grid-template-columns: minmax(7rem, 40%) 1fr; gap: .5rem; padding: .35rem 0; border-bottom: 1px solid var(--brand-surface-subtle); font-size: .8125rem; }
        .ccf-row:last-child { border-bottom: 0; }
        .ccf-row dt { font-weight: 400; color: var(--brand-text-secondary); overflow-wrap: anywhere; }
        .ccf-row dd { margin: 0; overflow-wrap: anywhere; }
        .ccf-long { white-space: pre-wrap; }
        .ccf-removed { color: #b54708; font-style: italic; }
        .ccf-required { color: var(--brand-danger); margin-left: 2px; }
        .ccf-form { display: flex; flex-direction: column; gap: .75rem; }
        .ccf-field { display: flex; flex-direction: column; gap: .25rem; font-size: .8125rem; }
        .ccf-field > label { font-weight: 600; }
        .ccf-check { display: flex; align-items: center; gap: .5rem; }
        .ccf-input { width: 100%; border: 1px solid var(--brand-border-strong); border-radius: 4px; padding: 6px 8px; font-size: 13px; background: #fff; }
        .ccf-input:focus { outline: none; border-color: var(--brand-primary); box-shadow: 0 0 0 1px var(--brand-primary); }
        .ccf-error { color: var(--brand-danger); }
        .ccf-buttons { display: flex; justify-content: flex-end; gap: .5rem; }
        .ccf-btn { border: 1px solid var(--brand-border-strong); background: #fff; border-radius: 4px; padding: 4px 12px; font-size: 12px; cursor: pointer; }
        .ccf-btn-primary { background: var(--brand-primary); border-color: var(--brand-primary); color: #fff; }
        .ccf-btn[disabled] { opacity: .5; cursor: default; }
    `],
})
export class CrmCustomFieldsComponent implements OnChanges, OnDestroy {
    private readonly service = inject(CustomFieldValuesService);
    private loadSubscription?: Subscription;
    private saveSubscription?: Subscription;

    @Input({ required: true }) entityType!: CustomFieldRecordType;
    @Input({ required: true }) recordId = '';
    /** Shown, not editable (a converted lead, for one). */
    @Input() readOnly = false;
    @Input() title = 'Custom fields';

    readonly rules = CUSTOM_FIELD_VALUE_RULES;
    fields: CustomFieldView[] = [];
    loading = false;
    loadError: string | null = null;
    editing = false;
    drafts: Record<string, CustomFieldDraft> = {};
    errors: Record<string, string> = {};
    saving = false;
    status: Status | null = null;

    /** Nothing to show: no active fields for this record type (and no error to tell). The page hides the card. */
    get isHidden(): boolean {
        return !this.loadError && this.fields.length === 0;
    }

    ngOnChanges(changes: SimpleChanges): void {
        if (changes['entityType'] || changes['recordId']) {
            if (this.entityType && GUID.test(this.recordId ?? '')) {
                this.load();
            } else {
                // Not a saved record (yet): nothing to read, nothing shown.
                this.loadSubscription?.unsubscribe();
                this.fields = [];
                this.loadError = null;
                this.loading = false;
                this.editing = false;
            }
        }
        if (changes['readOnly'] && this.readOnly && this.editing) {
            this.cancel();
        }
    }

    ngOnDestroy(): void {
        this.loadSubscription?.unsubscribe();
        this.saveSubscription?.unsubscribe();
    }

    load(): void {
        this.loadSubscription?.unsubscribe(); // only the latest record's answer counts
        this.saveSubscription?.unsubscribe();
        this.saving = false;
        this.editing = false;
        this.errors = {};
        this.status = null;
        this.loading = true;
        this.loadError = null;
        this.loadSubscription = this.service.get(this.entityType, this.recordId).subscribe({
            next: fields => {
                this.fields = fields;
                this.loading = false;
            },
            error: error => {
                this.fields = [];
                this.loadError = customFieldValuesErrorMessage(error, 'read');
                this.loading = false;
            },
        });
    }

    edit(): void {
        if (this.readOnly) { return; }
        this.drafts = Object.fromEntries(this.fields.map(f => [f.key, draftOf(f)]));
        this.errors = {};
        this.status = null;
        this.editing = true;
    }

    cancel(): void {
        this.editing = false;
        this.errors = {};
    }

    /** Checks every value, then sends the changed ones; nothing is sent while one is not valid. */
    save(): void {
        if (this.saving) { return; }
        const errors: Record<string, string> = {};
        const values: Record<string, CustomFieldValue> = {};
        for (const field of this.fields) {
            const parsed = parseDraft(field, this.drafts[field.key] ?? draftOf(field));
            if (parsed.error) { errors[field.key] = parsed.error; }
            else if (isChanged(field, parsed.value)) { values[field.key] = parsed.value; }
        }
        this.errors = errors;
        if (Object.keys(errors).length) {
            this.status = { severity: 'error', text: 'Some values are not valid. Check the fields marked below.' };
            return;
        }
        if (!Object.keys(values).length) {
            this.editing = false;
            this.status = { severity: 'info', text: 'Nothing changed.' };
            return;
        }

        this.saving = true;
        this.status = null;
        this.saveSubscription = this.service.save(this.entityType, this.recordId, values).subscribe({
            next: fields => {
                this.fields = fields;
                this.saving = false;
                this.editing = false;
                this.status = { severity: 'success', text: 'Custom fields saved.' };
            },
            error: error => {
                this.saving = false;
                this.errors = fieldErrorsOf(error);
                this.status = { severity: 'error', text: customFieldValuesErrorMessage(error, 'save') };
            },
        });
    }

    display(field: CustomFieldView): string { return displayValue(field); }
    removed(field: CustomFieldView): boolean { return isRemovedOption(field); }
    trackByKey(_: number, field: CustomFieldView): string { return field.key; }
}
