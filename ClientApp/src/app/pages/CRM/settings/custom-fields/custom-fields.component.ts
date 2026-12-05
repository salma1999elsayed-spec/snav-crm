import { Component, OnDestroy, OnInit, inject } from '@angular/core';
import { NgFor, NgIf, SlicePipe } from '@angular/common';
import { FormsModule } from '@angular/forms';
import { Observable, Subscription, forkJoin, of } from 'rxjs';
import { ButtonModule } from 'primeng/button';
import { DialogModule } from 'primeng/dialog';
import { DropdownModule } from 'primeng/dropdown';
import { InputSwitchModule } from 'primeng/inputswitch';
import { InputTextModule } from 'primeng/inputtext';
import { InputTextareaModule } from 'primeng/inputtextarea';
import { MessageModule } from 'primeng/message';
import { TableModule } from 'primeng/table';
import { TagModule } from 'primeng/tag';
import { TooltipModule } from 'primeng/tooltip';
import {
    CUSTOM_FIELD_ENTITY_TYPES, CUSTOM_FIELD_RULES, CUSTOM_FIELD_TYPES, CUSTOM_FIELD_TYPE_LABELS, CustomFieldDefinition,
    CustomFieldEntityType, CustomFieldType, CustomFieldsService, customFieldErrorMessage,
    keyFromLabel, optionsError, parseOptions,
} from './custom-fields.service';

/** What the create / edit dialog holds. Options are typed one per line. */
export interface CustomFieldForm {
    label: string;
    key: string;
    type: CustomFieldType;
    optionsText: string;
    isRequired: boolean;
    helpText: string;
}

export type CustomFieldFormErrors = Partial<Record<'label' | 'key' | 'options' | 'helpText', string>>;

export const emptyCustomFieldForm = (): CustomFieldForm => ({ label: '', key: '', type: 'Text', optionsText: '', isRequired: false, helpText: '' });

/** Why the form cannot be saved, by field (none: it can). Key and type are only checked when creating: they never change. */
export function formErrors(form: CustomFieldForm, creating: boolean): CustomFieldFormErrors {
    const errors: CustomFieldFormErrors = {};
    const label = form.label.trim();
    if (!label) { errors.label = 'Label is required.'; }
    else if (label.length > CUSTOM_FIELD_RULES.labelMaxLength) { errors.label = `At most ${CUSTOM_FIELD_RULES.labelMaxLength} characters.`; }
    if (creating && !CUSTOM_FIELD_RULES.keyPattern.test(form.key)) {
        errors.key = '2–50 characters: lowercase letters, digits and _, starting with a letter.';
    }
    if (form.type === 'Picklist') {
        const error = optionsError(parseOptions(form.optionsText));
        if (error) { errors.options = error; }
    }
    if (form.helpText.trim().length > CUSTOM_FIELD_RULES.helpTextMaxLength) {
        errors.helpText = `At most ${CUSTOM_FIELD_RULES.helpTextMaxLength} characters.`;
    }
    return errors;
}

interface Status { severity: 'success' | 'info' | 'warn' | 'error'; text: string }

/**
 * /crm/settings/custom-fields (CRM.Admin, adminGuard): the custom fields of each record type, in display order, with
 * create, edit (key and type stay as they are), reorder, activate / deactivate and delete. Deleting a field that has
 * values on records deactivates it instead, and keeps the values.
 */
@Component({
    selector: 'app-custom-fields',
    standalone: true,
    imports: [NgIf, NgFor, SlicePipe, FormsModule, ButtonModule, DialogModule, DropdownModule, InputSwitchModule, InputTextModule,
        InputTextareaModule, MessageModule, TableModule, TagModule, TooltipModule],
    template: `
        <div class="cf">
          <div class="cf-title">
            <div>
              <h1>Custom fields</h1>
              <p class="cf-muted cf-hint">Fields your team fills in on leads, contacts, accounts and opportunities, in the order shown.</p>
            </div>
            <p-button label="New field" icon="pi pi-plus" (onClick)="openCreate()" [disabled]="loading || !!loadError"
              data-test="new"></p-button>
          </div>

          <div class="cf-tabs" role="tablist" aria-label="Record type">
            <button *ngFor="let type of entityTypes" type="button" role="tab" class="cf-tab"
              [class.cf-tab--active]="type === entityType" [attr.aria-selected]="type === entityType"
              (click)="selectEntityType(type)" [attr.data-test]="'tab-' + type">{{ entityLabels[type] }}</button>
          </div>

          <div aria-live="polite">
            <p-message *ngIf="status" [severity]="status.severity" [text]="status.text" data-test="status"></p-message>
          </div>
          <p-message *ngIf="loadError" severity="error" [text]="loadError" data-test="load-error"></p-message>

          <p-table [value]="fields" [loading]="loading" dataKey="id" [tableStyle]="{ 'min-width': '52rem' }" data-test="fields">
            <ng-template pTemplate="header">
              <tr><th class="cf-order">Order</th><th>Field</th><th>Type</th><th>Required</th><th>Options</th><th>Status</th><th class="cf-actions"></th></tr>
            </ng-template>
            <ng-template pTemplate="body" let-field let-i="rowIndex">
              <tr data-test="field-row" [class.cf-inactive]="!field.isActive">
                <td class="cf-order">
                  <p-button icon="pi pi-arrow-up" [text]="true" [rounded]="true" size="small" [disabled]="i === 0 || busy"
                    (onClick)="move(i, -1)" [attr.aria-label]="'Move ' + field.label + ' up'" data-test="up"></p-button>
                  <p-button icon="pi pi-arrow-down" [text]="true" [rounded]="true" size="small" [disabled]="i === fields.length - 1 || busy"
                    (onClick)="move(i, 1)" [attr.aria-label]="'Move ' + field.label + ' down'" data-test="down"></p-button>
                </td>
                <td>
                  <div class="cf-label" data-test="label">{{ field.label }}</div>
                  <small class="cf-muted cf-key">{{ field.key }}</small>
                  <small *ngIf="field.helpText" class="cf-muted cf-help">{{ field.helpText }}</small>
                </td>
                <td data-test="type">{{ typeLabels[field.type] || field.type }}</td>
                <td data-test="required">{{ field.isRequired ? 'Required' : 'Optional' }}</td>
                <td data-test="options">
                  <span *ngIf="!field.options.length" class="cf-muted">—</span>
                  <span *ngFor="let option of field.options | slice: 0 : 6" class="cf-chip">{{ option }}</span>
                  <span *ngIf="field.options.length > 6" class="cf-muted">+{{ field.options.length - 6 }} more</span>
                </td>
                <td><p-tag [value]="field.isActive ? 'Active' : 'Inactive'" [severity]="field.isActive ? 'success' : 'secondary'"
                  data-test="state"></p-tag></td>
                <td class="cf-actions">
                  <p-button icon="pi pi-pencil" [text]="true" [rounded]="true" [disabled]="busy" (onClick)="openEdit(field)"
                    pTooltip="Edit" [attr.aria-label]="'Edit ' + field.label" data-test="edit"></p-button>
                  <p-button [icon]="field.isActive ? 'pi pi-eye-slash' : 'pi pi-eye'" [text]="true" [rounded]="true" [disabled]="busy"
                    (onClick)="setActive(field, !field.isActive)" [pTooltip]="field.isActive ? 'Deactivate' : 'Activate'"
                    [attr.aria-label]="(field.isActive ? 'Deactivate ' : 'Activate ') + field.label" data-test="toggle"></p-button>
                  <p-button icon="pi pi-trash" [text]="true" [rounded]="true" severity="danger" [disabled]="busy"
                    (onClick)="askDelete(field)" pTooltip="Delete" [attr.aria-label]="'Delete ' + field.label" data-test="delete"></p-button>
                </td>
              </tr>
            </ng-template>
            <ng-template pTemplate="emptymessage">
              <tr><td colspan="7" data-test="empty">{{ entityLabels[entityType] }} has no custom fields yet.</td></tr>
            </ng-template>
          </p-table>
        </div>

        <!-- Create / edit -->
        <p-dialog [(visible)]="dialogVisible" [modal]="true" [style]="{ width: '34rem' }" [breakpoints]="{ '640px': '95vw' }"
          [header]="editing ? 'Edit ' + editing.label : 'New ' + entityLabels[entityType].toLowerCase() + ' field'"
          [closable]="!saving" (onHide)="closeDialog()">
          <form class="cf-form" (ngSubmit)="save()" data-test="form" *ngIf="dialogVisible">
            <div class="cf-field">
              <label for="cf-label">Label</label>
              <input pInputText id="cf-label" name="label" [(ngModel)]="form.label" (ngModelChange)="onLabelChange()"
                [maxlength]="rules.labelMaxLength" autocomplete="off" data-test="form-label" />
              <small class="cf-error" *ngIf="submitted && errors.label" data-test="error-label">{{ errors.label }}</small>
            </div>
            <div class="cf-field">
              <label for="cf-key">Key</label>
              <input pInputText id="cf-key" name="key" [(ngModel)]="form.key" (ngModelChange)="keyEdited = true"
                [readonly]="!!editing" [disabled]="!!editing" autocomplete="off" spellcheck="false" data-test="form-key" />
              <small class="cf-muted" *ngIf="editing">The key cannot change: imports and the API use it.</small>
              <small class="cf-muted" *ngIf="!editing">Used by imports and the API. It cannot be changed later.</small>
              <small class="cf-error" *ngIf="submitted && errors.key" data-test="error-key">{{ errors.key }}</small>
            </div>
            <div class="cf-field">
              <label for="cf-type">Type</label>
              <p-dropdown inputId="cf-type" name="type" [(ngModel)]="form.type" [options]="typeOptions" optionLabel="label"
                optionValue="value" [disabled]="!!editing" appendTo="body" data-test="form-type"></p-dropdown>
              <small class="cf-muted" *ngIf="editing">The type cannot change: the values saved depend on it.</small>
            </div>
            <div class="cf-field" *ngIf="form.type === 'Picklist'">
              <label for="cf-options">Options (one per line)</label>
              <textarea pInputTextarea id="cf-options" name="options" rows="5" [(ngModel)]="form.optionsText"
                data-test="form-options"></textarea>
              <small class="cf-muted">{{ optionCount }} option{{ optionCount === 1 ? '' : 's' }} (1–{{ rules.maxOptions }}, each different).
                <ng-container *ngIf="editing">Renaming or removing an option does not change values already saved.</ng-container></small>
              <small class="cf-error" *ngIf="submitted && errors.options" data-test="error-options">{{ errors.options }}</small>
            </div>
            <div class="cf-field cf-switch">
              <p-inputSwitch inputId="cf-required" name="isRequired" [(ngModel)]="form.isRequired" data-test="form-required"></p-inputSwitch>
              <label for="cf-required">Required <small class="cf-muted">(once set, a value cannot be cleared)</small></label>
            </div>
            <div class="cf-field">
              <label for="cf-help">Help text</label>
              <input pInputText id="cf-help" name="helpText" [(ngModel)]="form.helpText" [maxlength]="rules.helpTextMaxLength"
                autocomplete="off" placeholder="Optional: shown next to the field" data-test="form-help" />
              <small class="cf-error" *ngIf="submitted && errors.helpText" data-test="error-help">{{ errors.helpText }}</small>
            </div>
            <p-message *ngIf="dialogError" severity="error" [text]="dialogError" data-test="dialog-error"></p-message>
            <div class="cf-buttons">
              <p-button type="button" label="Cancel" severity="secondary" [text]="true" [disabled]="saving" (onClick)="dialogVisible = false"
                data-test="cancel"></p-button>
              <p-button type="submit" [label]="editing ? 'Save' : 'Create'" icon="pi pi-check" [loading]="saving" data-test="save"></p-button>
            </div>
          </form>
        </p-dialog>

        <!-- Delete -->
        <p-dialog [visible]="!!deleteTarget" (visibleChange)="onDeleteVisibleChange($event)" [modal]="true"
          [style]="{ width: '28rem' }" [breakpoints]="{ '640px': '95vw' }" header="Delete field" [closable]="!deleting">
          <ng-container *ngIf="deleteTarget">
            <p data-test="delete-text">Delete <strong>{{ deleteTarget.label }}</strong>? If records already have a value for it,
              it is deactivated instead and the values are kept.</p>
            <p-message *ngIf="deleteError" severity="error" [text]="deleteError" data-test="delete-error"></p-message>
            <div class="cf-buttons">
              <p-button label="Cancel" severity="secondary" [text]="true" [disabled]="deleting" (onClick)="deleteTarget = null"
                data-test="delete-cancel"></p-button>
              <p-button label="Delete" icon="pi pi-trash" severity="danger" [loading]="deleting" (onClick)="confirmDelete()"
                data-test="delete-confirm"></p-button>
            </div>
          </ng-container>
        </p-dialog>`,
    styles: [`
        .cf-title { display: flex; justify-content: space-between; align-items: flex-start; gap: 1rem; flex-wrap: wrap; margin-bottom: 1rem; }
        .cf-title h1 { margin: 0 0 .25rem; }
        .cf-hint { margin: 0; }
        .cf-muted { color: var(--text-color-secondary, var(--brand-text-secondary)); }
        .cf-tabs { display: flex; gap: .25rem; flex-wrap: wrap; border-bottom: 1px solid var(--surface-border, var(--brand-border)); margin-bottom: 1rem; }
        .cf-tab { background: none; border: 0; border-bottom: 2px solid transparent; padding: .6rem 1rem; cursor: pointer;
          font: inherit; color: var(--text-color-secondary, var(--brand-text-secondary)); margin-bottom: -1px; }
        .cf-tab--active { color: var(--primary-color, #5867e8); border-bottom-color: var(--primary-color, #5867e8); font-weight: 600; }
        .cf-tab:focus-visible { outline: 2px solid var(--primary-color, #5867e8); outline-offset: -2px; }
        .cf-order { width: 6.5rem; white-space: nowrap; }
        .cf-actions { width: 10rem; white-space: nowrap; text-align: right; }
        .cf-label { font-weight: 600; }
        .cf-key { font-family: monospace; display: block; }
        .cf-help { display: block; max-width: 22rem; overflow-wrap: anywhere; }
        .cf-chip { display: inline-block; padding: .1rem .5rem; margin: 0 .25rem .25rem 0; border-radius: 1rem;
          background: var(--surface-100, var(--brand-surface-subtle)); font-size: .8125rem; }
        .cf-inactive td { opacity: .65; }
        .cf-form { display: flex; flex-direction: column; gap: 1rem; }
        .cf-field { display: flex; flex-direction: column; gap: .3rem; }
        .cf-field > label { font-weight: 600; font-size: .875rem; }
        .cf-field input, .cf-field textarea { width: 100%; }
        .cf-switch { flex-direction: row; align-items: center; gap: .75rem; }
        .cf-error { color: var(--red-600, var(--brand-danger)); }
        .cf-buttons { display: flex; justify-content: flex-end; gap: .5rem; margin-top: .5rem; }
        p-message { display: block; margin-bottom: 1rem; }`],
})
export class CustomFieldsComponent implements OnInit, OnDestroy {
    private readonly service = inject(CustomFieldsService);
    private loadSubscription?: Subscription;

    readonly entityTypes = CUSTOM_FIELD_ENTITY_TYPES;
    readonly entityLabels: Record<CustomFieldEntityType, string> = { Lead: 'Lead', Contact: 'Contact', Account: 'Account', Opportunity: 'Opportunity' };
    readonly typeLabels: Record<string, string> = CUSTOM_FIELD_TYPE_LABELS;
    readonly typeOptions = CUSTOM_FIELD_TYPES.map(value => ({ value, label: CUSTOM_FIELD_TYPE_LABELS[value] }));
    readonly rules = CUSTOM_FIELD_RULES;

    entityType: CustomFieldEntityType = 'Lead';
    fields: CustomFieldDefinition[] = [];
    loading = true;
    loadError: string | null = null;
    status: Status | null = null;
    /** A row action (reorder, activate, deactivate) is being saved: the row buttons wait. */
    busy = false;

    dialogVisible = false;
    editing: CustomFieldDefinition | null = null;
    form: CustomFieldForm = emptyCustomFieldForm();
    keyEdited = false;
    submitted = false;
    saving = false;
    dialogError: string | null = null;

    deleteTarget: CustomFieldDefinition | null = null;
    deleting = false;
    deleteError: string | null = null;

    ngOnInit(): void {
        this.load();
    }

    ngOnDestroy(): void {
        this.loadSubscription?.unsubscribe();
    }

    get errors(): CustomFieldFormErrors {
        return formErrors(this.form, !this.editing);
    }

    get optionCount(): number {
        return parseOptions(this.form.optionsText).length;
    }

    selectEntityType(type: CustomFieldEntityType): void {
        if (type === this.entityType) { return; }
        this.entityType = type;
        this.status = null;
        this.load();
    }

    load(): void {
        this.loadSubscription?.unsubscribe(); // only the latest record type's answer counts
        this.loading = true;
        this.loadError = null;
        this.loadSubscription = this.service.list(this.entityType).subscribe({
            next: fields => {
                this.fields = [...fields].sort((a, b) => a.sortOrder - b.sortOrder || a.label.localeCompare(b.label));
                this.loading = false;
            },
            error: error => {
                this.fields = [];
                this.loadError = customFieldErrorMessage(error);
                this.loading = false;
            },
        });
    }

    openCreate(): void {
        this.editing = null;
        this.form = emptyCustomFieldForm();
        this.keyEdited = false;
        this.openDialog();
    }

    openEdit(field: CustomFieldDefinition): void {
        this.editing = field;
        this.form = {
            label: field.label, key: field.key, type: field.type, optionsText: field.options.join('\n'),
            isRequired: field.isRequired, helpText: field.helpText ?? '',
        };
        this.keyEdited = true;
        this.openDialog();
    }

    /** While creating, the key follows the label until the admin types one. */
    onLabelChange(): void {
        if (!this.editing && !this.keyEdited) {
            this.form.key = keyFromLabel(this.form.label);
        }
    }

    closeDialog(): void {
        this.dialogVisible = false;
        this.editing = null;
        this.dialogError = null;
        this.submitted = false;
    }

    save(): void {
        if (this.saving) { return; }
        this.submitted = true;
        this.dialogError = null;
        if (Object.keys(this.errors).length) { return; }

        const form = this.form;
        const options = form.type === 'Picklist' ? parseOptions(form.optionsText) : undefined;
        const editing = this.editing;
        const request: Observable<CustomFieldDefinition> = editing
            ? this.service.update(editing.id, {
                label: form.label.trim(), isRequired: form.isRequired, helpText: form.helpText.trim(),
                ...(options ? { options } : {}),
            })
            : this.service.create({
                entityType: this.entityType, key: form.key, label: form.label.trim(), type: form.type,
                options: options ?? null, isRequired: form.isRequired, helpText: form.helpText.trim() || null,
            });
        this.saving = true;
        request.subscribe({
            next: saved => {
                this.saving = false;
                this.closeDialog();
                this.say('success', editing ? `${saved.label} was saved.` : `${saved.label} was created.`);
                this.load();
            },
            error: error => {
                this.saving = false;
                this.dialogError = customFieldErrorMessage(error, editing ? 'save the field' : 'create the field');
            },
        });
    }

    setActive(field: CustomFieldDefinition, isActive: boolean): void {
        this.runRowAction(this.service.update(field.id, { isActive }),
            isActive ? `${field.label} is active again.` : `${field.label} was deactivated. Its values are kept.`,
            isActive ? 'activate the field' : 'deactivate the field');
    }

    /** Moves a field one place up or down: the fields whose place changed get their new order (0, 1, 2…). */
    move(index: number, step: -1 | 1): void {
        const target = index + step;
        if (this.busy || target < 0 || target >= this.fields.length) { return; }
        const reordered = [...this.fields];
        [reordered[index], reordered[target]] = [reordered[target], reordered[index]];
        const updates = reordered
            .map((field, sortOrder) => ({ field, sortOrder }))
            .filter(({ field, sortOrder }) => field.sortOrder !== sortOrder)
            .map(({ field, sortOrder }) => this.service.update(field.id, { sortOrder }));
        this.fields = reordered; // shown at once; the list is read again once saved
        this.runRowAction(updates.length ? forkJoin(updates) : of([]), null, 'save the new order');
    }

    askDelete(field: CustomFieldDefinition): void {
        this.deleteTarget = field;
        this.deleteError = null;
    }

    onDeleteVisibleChange(visible: boolean): void {
        if (!visible && !this.deleting) { this.deleteTarget = null; }
    }

    confirmDelete(): void {
        const field = this.deleteTarget;
        if (!field || this.deleting) { return; }
        this.deleting = true;
        this.deleteError = null;
        this.service.remove(field.id).subscribe({
            next: result => {
                this.deleting = false;
                this.deleteTarget = null;
                if (result.outcome === 'Deactivated') {
                    this.say('info', `${field.label} has values on records, so it was deactivated instead of deleted. Its values are kept.`);
                } else {
                    this.say('success', `${field.label} was deleted.`);
                }
                this.load();
            },
            error: error => {
                this.deleting = false;
                this.deleteError = customFieldErrorMessage(error, 'delete the field');
            },
        });
    }

    private openDialog(): void {
        this.submitted = false;
        this.dialogError = null;
        this.dialogVisible = true;
    }

    private runRowAction(request: Observable<unknown>, success: string | null, what: string): void {
        this.busy = true;
        this.status = null;
        request.subscribe({
            next: () => {
                this.busy = false;
                if (success) { this.say('success', success); }
                this.load();
            },
            error: error => {
                this.busy = false;
                this.say('error', customFieldErrorMessage(error, what));
                this.load(); // shows what was saved
            },
        });
    }

    private say(severity: Status['severity'], text: string): void {
        this.status = { severity, text };
    }
}
