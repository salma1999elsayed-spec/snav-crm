import { Injectable, inject } from '@angular/core';
import { HttpClient, HttpErrorResponse } from '@angular/common/http';
import { Observable } from 'rxjs';
import { getUrl } from 'src/environments/environment';

// ---- the API's custom field value contracts (Services/CRM/CustomFields/CustomFieldValuesEndpoint) ----

export type CustomFieldRecordType = 'Lead' | 'Contact' | 'Account' | 'Opportunity';
export type CustomFieldValueType = 'Text' | 'LongText' | 'Number' | 'Date' | 'Checkbox' | 'Picklist';
/** A value as the API sends it: text, a number, "yyyy-MM-dd", true/false, or null (not set). */
export type CustomFieldValue = string | number | boolean | null;

/** One active field of a record and its value. */
export interface CustomFieldView {
    key: string;
    label: string;
    type: CustomFieldValueType;
    options: string[];
    isRequired: boolean;
    helpText: string | null;
    sortOrder: number;
    value: CustomFieldValue;
}

/** The record routes of the API (its own spelling: Opportunitys). */
const ROUTES: Record<CustomFieldRecordType, string> = {
    Lead: 'Leads', Contact: 'Contacts', Account: 'Accounts', Opportunity: 'Opportunitys',
};

/** The API's limits on a value. */
export const CUSTOM_FIELD_VALUE_RULES = {
    textMaxLength: 255,
    longTextMaxLength: 4000,
    maxNumber: 100_000_000_000_000, // < 10^14
    maxDecimals: 4,
} as const;

/** api/{tenant}/CRM/{Leads|Contacts|Accounts|Opportunitys}/v1/{id}/custom-fields; AuthInterceptor fills in the tenant. */
export function customFieldValuesUrl(recordType: CustomFieldRecordType, recordId: string): string {
    return `${getUrl(ROUTES[recordType]).replace(/\/+$/, '')}/${encodeURIComponent(recordId)}/custom-fields`;
}

interface Problem { title?: string; detail?: string; errors?: Record<string, string[]> }

/** The API's reasons per field key (`values.<key>`), from a 400 problem body. */
export function fieldErrorsOf(error: unknown): Record<string, string> {
    const result: Record<string, string> = {};
    if (error instanceof HttpErrorResponse && error.status === 400 && error.error && typeof error.error === 'object') {
        for (const [name, reasons] of Object.entries((error.error as Problem).errors ?? {})) {
            const key = name.startsWith('values.') ? name.slice('values.'.length) : name;
            if (reasons?.length) { result[key] = reasons.join(' '); }
        }
    }
    return result;
}

/** What to tell the user when reading or saving the custom fields fails; `what` is "read" or "save". */
export function customFieldValuesErrorMessage(error: unknown, what: 'read' | 'save' = 'read'): string {
    if (error instanceof HttpErrorResponse) {
        const problem: Problem | null = error.error && typeof error.error === 'object' ? error.error as Problem : null;
        if (error.status === 400) { return 'Some values are not valid. Check the fields marked below.'; }
        if (error.status === 401) { return 'Your session has ended. Sign in again.'; }
        if (error.status === 403) { return 'You do not have access to these custom fields.'; }
        if (error.status === 404) { return 'This record was not found, or it is not visible to you.'; }
        if (error.status === 409) { return problem?.detail ?? 'Someone else changed these fields at the same time. Reload and try again.'; }
        if (error.status === 0) { return 'The server cannot be reached. Check your connection and try again.'; }
    }
    return what === 'save' ? 'The custom fields could not be saved. Try again in a moment.'
        : 'The custom fields could not be read. Try again in a moment.';
}

/** A record's custom field values (staff who can see the record; the API checks it). */
@Injectable({ providedIn: 'root' })
export class CustomFieldValuesService {
    private readonly http = inject(HttpClient);

    /** The active fields of the record's type, in display order, with the record's values. */
    get(recordType: CustomFieldRecordType, recordId: string): Observable<CustomFieldView[]> {
        return this.http.get<CustomFieldView[]>(customFieldValuesUrl(recordType, recordId));
    }

    /** Changes only the keys sent (null clears); answers with the fields as saved. */
    save(recordType: CustomFieldRecordType, recordId: string, values: Record<string, CustomFieldValue>): Observable<CustomFieldView[]> {
        return this.http.put<CustomFieldView[]>(customFieldValuesUrl(recordType, recordId), { values });
    }
}
