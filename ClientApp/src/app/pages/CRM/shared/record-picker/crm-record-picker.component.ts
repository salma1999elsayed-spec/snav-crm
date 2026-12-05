import { CommonModule } from '@angular/common';
import { HttpClient } from '@angular/common/http';
import { Component, EventEmitter, Input, Output, forwardRef } from '@angular/core';
import { ControlValueAccessor, FormsModule, NG_VALUE_ACCESSOR } from '@angular/forms';
import { AutoCompleteCompleteEvent, AutoCompleteModule } from 'primeng/autocomplete';
import { Observable, of } from 'rxjs';
import { catchError, map } from 'rxjs/operators';
import { getUrl } from 'src/environments/environment';
import { unwrapEnvelope } from '../../api/crm-api.contract';

/** A record as a picker shows it. */
export interface PickedRecord {
  id: string;
  text: string;
}

/**
 * Reads records as `{ id, text }` from the gateway's lookup endpoints: a page of matches as the user types
 * (`{Entity}/v1/lookup/page`), and the names of records already chosen (`lookup/getallbyids`).
 */
export class RecordLookupApi {
  constructor(private http: HttpClient) { }

  search(entity: string, text: string, pageSize = 20, filters: Record<string, string> = {}): Observable<PickedRecord[]> {
    const body = {
      pageIndex: 1, pageSize, search: text?.trim() ?? '',
      filters: Object.fromEntries(Object.entries(filters).filter(([, v]) => !!v).map(([k, v]) => [k, { value: v, conOp: 0 }])),
    };
    return this.http.post<unknown>(getUrl(entity) + 'lookup/page', body).pipe(
      map(res => ((unwrapEnvelope<any>(res)?.items ?? []) as any[]).map(toPicked).filter(r => !!r.id)),
      catchError(() => of([])),
    );
  }

  namesOf(entity: string, ids: string[]): Observable<PickedRecord[]> {
    const wanted = ids.filter(Boolean);
    if (!wanted.length) { return of([]); }
    return this.http.post<unknown>(getUrl(entity) + 'lookup/getallbyids', { ids: wanted }).pipe(
      map(res => { const data = unwrapEnvelope<any>(res); return ((data?.items ?? data ?? []) as any[]).map(toPicked); }),
      catchError(() => of([])),
    );
  }
}

function toPicked(item: any): PickedRecord {
  return { id: String(item?.id ?? item?.Id ?? ''), text: String(item?.text ?? item?.Text ?? item?.name ?? '') };
}

/**
 * A record picker that searches the server as the user types, instead of a dropdown over a whole table read into
 * the browser (Accounts/all). Its value is the record's id: `<crm-record-picker entity="Accounts" [(ngModel)]="accountId">`.
 */
@Component({
  selector: 'crm-record-picker',
  standalone: true,
  imports: [CommonModule, FormsModule, AutoCompleteModule],
  providers: [{ provide: NG_VALUE_ACCESSOR, useExisting: forwardRef(() => CrmRecordPickerComponent), multi: true }],
  template: `
    <p-autoComplete [(ngModel)]="selected" [suggestions]="suggestions" (completeMethod)="search($event)"
      field="text" [dropdown]="true" [forceSelection]="true" [showClear]="true" [placeholder]="placeholder"
      [disabled]="disabled" [inputId]="inputId" [appendTo]="appendTo" [styleClass]="styleClass" [inputStyleClass]="'w-100'"
      [delay]="300" [minLength]="0" emptyMessage="No matches" [showEmptyMessage]="true"
      (onSelect)="choose($event.value)" (onClear)="choose(null)">
    </p-autoComplete>
  `,
})
export class CrmRecordPickerComponent implements ControlValueAccessor {
  /** The gateway entity searched: Accounts, Contacts, Leads, Opportunitys... */
  @Input() entity = 'Accounts';
  @Input() placeholder = '--None--';
  @Input() inputId?: string;
  @Input() appendTo: any = 'body';
  @Input() styleClass = 'w-100';
  /** Extra equality filters on the search (e.g. a contact picker limited to one AccountId). */
  @Input() filters: Record<string, string> = {};
  /** Ids never offered (e.g. an account itself as its own parent). */
  @Input() excludeIds: string[] = [];
  /** The record chosen, with its name, when it changes. */
  @Output() picked = new EventEmitter<PickedRecord | null>();

  selected: PickedRecord | null = null;
  suggestions: PickedRecord[] = [];
  disabled = false;

  private readonly api: RecordLookupApi;
  private onChange: (id: string | null) => void = () => { };
  private onTouched: () => void = () => { };

  constructor(http: HttpClient) {
    this.api = new RecordLookupApi(http);
  }

  search(event: AutoCompleteCompleteEvent): void {
    this.api.search(this.entity, event.query, 20, this.filters).subscribe(rows => {
      this.suggestions = rows.filter(r => !this.excludeIds.includes(r.id));
    });
  }

  choose(record: PickedRecord | null): void {
    this.selected = record;
    this.onChange(record?.id ?? null);
    this.onTouched();
    this.picked.emit(record);
  }

  writeValue(id: string | null): void {
    if (!id) { this.selected = null; return; }
    if (this.selected?.id === id) { return; }
    this.selected = { id, text: '' };
    this.api.namesOf(this.entity, [id]).subscribe(rows => {
      const hit = rows.find(r => r.id === id);
      if (hit && this.selected?.id === id) { this.selected = hit; }
    });
  }

  registerOnChange(fn: (id: string | null) => void): void { this.onChange = fn; }
  registerOnTouched(fn: () => void): void { this.onTouched = fn; }
  setDisabledState(disabled: boolean): void { this.disabled = disabled; }
}
