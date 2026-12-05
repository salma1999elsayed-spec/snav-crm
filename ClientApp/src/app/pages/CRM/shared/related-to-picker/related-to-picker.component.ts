import { Component, EventEmitter, Injectable, Input, OnDestroy, OnInit, Output } from '@angular/core';
import { CommonModule } from '@angular/common';
import { FormsModule } from '@angular/forms';
import { DropdownModule } from 'primeng/dropdown';
import { Observable, Subscription, catchError, map, of } from 'rxjs';

import { CrmPageApi } from '../server-paging';

export type RelatedType = 'none' | 'account' | 'opportunity' | 'contract' | 'case';

/** What an activity is related to besides the record it is logged on: nothing, an account, an opportunity, a contract or a case. */
export interface RelatedTo {
  type: RelatedType;
  id: string | null;
  name: string;
}

export const NO_RELATED: RelatedTo = { type: 'none', id: null, name: '' };

interface RecordOption { id: string; name: string; }

/** How many records a Related To search lists. */
const RELATED_PAGE_SIZE = 50;

/** The accounts, opportunities, contracts and cases an activity can be related to, searched on the server. */
@Injectable({ providedIn: 'root' })
export class RelatedRecordsService {
  constructor(private pageApi: CrmPageApi) {}

  /** A page of the records of a kind matching the text (the newest first when there is none). */
  search(type: Exclude<RelatedType, 'none'>, text: string): Observable<RecordOption[]> {
    const entity = { account: 'Accounts', opportunity: 'Opportunitys', contract: 'Contracts', case: 'Cases' }[type];
    return this.pageApi.page(entity, 1, RELATED_PAGE_SIZE, { search: text }).pipe(
      map(page => sortNamed(page.items.map((r: any) => ({ id: r.id ?? '', name: nameOf(type, r) })))),
      catchError(() => of([] as RecordOption[])),
    );
  }
}

/** How a record reads in the list: an account or opportunity by name, a contract or case by number and what it is about. */
function nameOf(type: RelatedType, r: any): string {
  switch (type) {
    case 'contract': return [r.contractNumber, r.accountName || r.$names?.account].filter(Boolean).join(' · ');
    case 'case': return [r.caseNumber, r.subject].filter(Boolean).join(' · ');
    default: return String(r.name || r.description || r.code || '').trim();
  }
}

function sortNamed(list: RecordOption[]): RecordOption[] {
  return list.filter(r => r.id && r.name).sort((a, b) => a.name.localeCompare(b.name));
}

/**
 * Related To on a new task, call or meeting: None, or a specific account or opportunity picked
 * from the ones on the server. It used to be a text box whose words were only appended to the
 * description, with no None and no way to pick an actual record.
 */
@Component({
  selector: 'crm-related-to-picker',
  standalone: true,
  imports: [CommonModule, FormsModule, DropdownModule],
  template: `
    <div class="d-flex gap-2 align-items-stretch">
      <p-dropdown [options]="types" [ngModel]="value.type" (ngModelChange)="setType($event)" optionLabel="label"
        optionValue="value" appendTo="body" styleClass="related-type" [style]="{ minWidth: '9.5rem' }"></p-dropdown>
      <p-dropdown *ngIf="value.type !== 'none'" class="flex-grow-1" styleClass="w-100" [options]="options"
        [ngModel]="value.id" (ngModelChange)="setRecord($event)" optionLabel="name" optionValue="id" [filter]="true"
        filterBy="name" [showClear]="true" appendTo="body" scrollHeight="240px" [loading]="loading" (onFilter)="search($event.filter)"
        [placeholder]="'Search ' + pluralOf(value.type) + '...'"
        [emptyMessage]="loading ? 'Loading...' : 'None found'"></p-dropdown>
    </div>
  `,
})
export class RelatedToPickerComponent implements OnInit, OnDestroy {
  @Input() value: RelatedTo = { ...NO_RELATED };
  @Output() valueChange = new EventEmitter<RelatedTo>();

  readonly types: { label: string; value: RelatedType }[] = [
    { label: 'None', value: 'none' },
    { label: 'Account', value: 'account' },
    { label: 'Opportunity', value: 'opportunity' },
    { label: 'Contract', value: 'contract' },
    { label: 'Case', value: 'case' },
  ];
  options: RecordOption[] = [];
  loading = false;

  constructor(private records: RelatedRecordsService) {}

  ngOnInit(): void {
    this.load(this.value.type);
  }

  setType(type: RelatedType): void {
    this.emit({ type, id: null, name: '' });
    this.options = [];
    this.load(type);
  }

  setRecord(id: string | null): void {
    this.emit({ ...this.value, id, name: this.options.find(o => o.id === id)?.name ?? '' });
  }

  pluralOf(type: RelatedType): string {
    return { none: '', account: 'accounts', opportunity: 'opportunities', contract: 'contracts', case: 'cases' }[type];
  }

  private sub?: Subscription;

  private searchTimer?: ReturnType<typeof setTimeout>;

  /** The list's search box: the server is searched once typing pauses. */
  search(text: string): void {
    clearTimeout(this.searchTimer);
    this.searchTimer = setTimeout(() => this.load(this.value.type, text || ''), 300);
  }

  private load(type: RelatedType, text = ''): void {
    this.sub?.unsubscribe();
    if (type === 'none') { this.options = []; return; }
    this.loading = true;
    this.sub = this.records.search(type, text).subscribe(list => {
      if (this.value.type !== type) { return; }
      // The record picked stays listed, whatever the search.
      const picked = this.value.id ? this.options.find(o => o.id === this.value.id)
        ?? (this.value.name ? { id: this.value.id, name: this.value.name } : undefined) : undefined;
      this.options = picked && !list.some(o => o.id === picked.id) ? [picked, ...list] : list;
      this.loading = false;
    });
  }

  ngOnDestroy(): void { this.sub?.unsubscribe(); clearTimeout(this.searchTimer); }

  private emit(value: RelatedTo): void {
    this.value = value;
    this.valueChange.emit(value);
  }
}
