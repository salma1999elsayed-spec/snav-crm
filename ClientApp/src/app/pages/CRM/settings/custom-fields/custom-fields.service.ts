import { Injectable, inject } from '@angular/core';
import { HttpClient, HttpErrorResponse, HttpParams } from '@angular/common/http';
import { Observable } from 'rxjs';
import { getUrl } from 'src/environments/environment';

// ---- the API's custom field definition contracts (Services/CRM/CustomFields) ----

export const CUSTOM_FIELD_ENTITY_TYPES = ['Lead', 'Contact', 'Account', 'Opportunity'] as const;
export type CustomFieldEntityType = typeof CUSTOM_FIELD_ENTITY_TYPES[number];

export const CUSTOM_FIELD_TYPES = ['Text', 'LongText', 'Number', 'Date', 'Checkbox', 'Picklist'] as const;
export type CustomFieldType = typeof CUSTOM_FIELD_TYPES[number];

export interface CustomFieldDefinition {
    id: string;
    entityType: CustomFieldEntityType;
    key: string;
    label: string;
    type: CustomFieldType;
    options: string[];
    isRequired: boolean;
    sortOrder: number;
    isActive: boolean;
    helpText: string | null;
    createdAt: string;
    lastModified: string | null;
}

export interface CreateCustomFieldDefinition {
    entityType: CustomFieldEntityType;
    key: string;
    label: string;
    type: CustomFieldType;
    options?: string[] | null;
    isRequired?: boolean;
    sortOrder?: number | null;
    isActive?: boolean;
    helpText?: string | null;
}

/** PUT: what is sent changes, what is left out stays; '' clears the help text. Key, type and entity type never change. */
export interface UpdateCustomFieldDefinition {
    label?: string;
    options?: string[];
    isRequired?: boolean;
    sortOrder?: number;
    isActive?: boolean;
    helpText?: string;
}

/** A field with values on records is deactivated instead of deleted (its values stay). */
export interface CustomFieldDeleteResult {
    id: string;
    outcome: 'Deleted' | 'Deactivated';
}

/** The API's rules (CustomFieldRules), checked here first so the admin hears about them before saving. */
export const CUSTOM_FIELD_RULES = {
    keyPattern: /^[a-z][a-z0-9_]{1,49}$/,
    labelMaxLength: 100,
    helpTextMaxLength: 250,
    maxOptions: 100,
    optionMaxLength: 100,
} as const;

export const CUSTOM_FIELD_TYPE_LABELS: Record<CustomFieldType, string> = {
    Text: 'Text', LongText: 'Long text', Number: 'Number', Date: 'Date', Checkbox: 'Checkbox', Picklist: 'Picklist',
};

/** api/{tenant}/CRM/CustomFieldDefinitions/v1[/path]; AuthInterceptor fills in the tenant. */
export function customFieldsUrl(path = ''): string {
    const base = getUrl('CustomFieldDefinitions').replace(/\/+$/, '');
    return path ? `${base}/${path}` : base;
}

/** A key suggested from a label: "Contract tier" → "contract_tier" (lowercase letters, digits and _, starting with a letter). */
export function keyFromLabel(label: string): string {
    const key = (label ?? '').normalize('NFKD').toLowerCase()
        .replace(/[^a-z0-9]+/g, '_').replace(/^[^a-z]+/, '').replace(/_+$/, '').slice(0, 50).replace(/_+$/, '');
    return key;
}

/** Picklist choices typed one per line: trimmed, blank lines left out. */
export function parseOptions(text: string): string[] {
    return (text ?? '').split(/\r?\n/).map(o => o.trim()).filter(o => o.length > 0);
}

/** Why a picklist's choices are not valid (1–100, distinct ignoring case, at most 100 characters each), or null. */
export function optionsError(options: string[]): string | null {
    if (!options.length) { return 'A picklist needs at least one option.'; }
    if (options.length > CUSTOM_FIELD_RULES.maxOptions) { return `At most ${CUSTOM_FIELD_RULES.maxOptions} options (${options.length} now).`; }
    const tooLong = options.find(o => o.length > CUSTOM_FIELD_RULES.optionMaxLength);
    if (tooLong) { return `An option has at most ${CUSTOM_FIELD_RULES.optionMaxLength} characters: "${tooLong.slice(0, 30)}…".`; }
    const seen = new Set<string>();
    for (const option of options) {
        const folded = option.toLowerCase();
        if (seen.has(folded)) { return `"${option}" is in the list twice. Options must be different from each other.`; }
        seen.add(folded);
    }
    return null;
}

interface Problem { title?: string; detail?: string; errors?: Record<string, string[]> }

/** What to tell the admin when a call fails; `what` names what was being done ("save the field"). */
export function customFieldErrorMessage(error: unknown, what = 'load the custom fields'): string {
    if (error instanceof HttpErrorResponse) {
        const problem: Problem | null = error.error && typeof error.error === 'object' ? error.error as Problem : null;
        if (error.status === 409 && problem?.title === 'KeyTaken') {
            return problem.detail ?? 'This record type already has a field with this key (inactive fields included). Choose another key.';
        }
        if (error.status === 409 && problem?.title === 'LimitReached') {
            return problem.detail ?? 'This record type has the most active custom fields it may have. Deactivate one first.';
        }
        if (error.status === 400 && problem?.errors) {
            const reasons = Object.values(problem.errors).flat();
            if (reasons.length) { return reasons.join(' '); }
        }
        if (error.status === 400) { return 'The field is not valid. Check what you entered.'; }
        if (error.status === 401) { return 'Your session has ended. Sign in again.'; }
        if (error.status === 403) { return 'Only workspace administrators can manage custom fields.'; }
        if (error.status === 404) { return 'This field no longer exists. It may have been deleted by someone else.'; }
        if (error.status === 0) { return 'The server cannot be reached. Check your connection and try again.'; }
    }
    return `Could not ${what}. Try again in a moment.`;
}

/** The workspace's custom field definitions (admins; the API enforces it). */
@Injectable({ providedIn: 'root' })
export class CustomFieldsService {
    private readonly http = inject(HttpClient);

    /** Every field of one record type, inactive ones included, in display order. */
    list(entityType: CustomFieldEntityType): Observable<CustomFieldDefinition[]> {
        const params = new HttpParams().set('entityType', entityType).set('includeInactive', true);
        return this.http.get<CustomFieldDefinition[]>(customFieldsUrl(), { params });
    }

    create(body: CreateCustomFieldDefinition): Observable<CustomFieldDefinition> {
        return this.http.post<CustomFieldDefinition>(customFieldsUrl(), body);
    }

    update(id: string, body: UpdateCustomFieldDefinition): Observable<CustomFieldDefinition> {
        return this.http.put<CustomFieldDefinition>(customFieldsUrl(id), body);
    }

    /** Deletes a field nobody has filled in; one with values is deactivated instead (the outcome says which). */
    remove(id: string): Observable<CustomFieldDeleteResult> {
        return this.http.delete<CustomFieldDeleteResult>(customFieldsUrl(id));
    }
}
