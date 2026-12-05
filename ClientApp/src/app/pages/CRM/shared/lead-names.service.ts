import { HttpClient } from '@angular/common/http';
import { Injectable, inject } from '@angular/core';
import { catchError, map, of } from 'rxjs';

import { getUrl } from 'src/environments/environment';
import { unwrapEnvelope } from '../api/crm-api.contract';
import { GUID_PATTERN } from '../crm-payload.util';

/** A lead's name as the pages show it: first and last name, else the full name, else the company. */
export function leadDisplayName(dto: any): string {
  const name = [dto?.firstName, dto?.lastName].filter(Boolean).join(' ').trim();
  return name || String(dto?.fullName || dto?.name || dto?.company || '').trim();
}

/**
 * The names of the leads activities came from ("Origin: Converted Lead - <name>"), read from the
 * server once per lead (Leads GET {id}) when a timeline first asks; '' until it has answered.
 */
@Injectable({ providedIn: 'root' })
export class LeadNamesService {
  private readonly http = inject(HttpClient);
  private readonly names = new Map<string, string>();
  private readonly asked = new Set<string>();

  name(leadId: string): string {
    const id = (leadId || '').toLowerCase();
    if (!GUID_PATTERN.test(id)) { return ''; }
    if (!this.asked.has(id)) {
      this.asked.add(id);
      this.http.get<unknown>(getUrl('Leads') + id).pipe(
        map(body => leadDisplayName(unwrapEnvelope<any>(body))),
        catchError(() => of('')),
      ).subscribe(name => { if (name) { this.names.set(id, name); } });
    }
    return this.names.get(id) ?? '';
  }
}
