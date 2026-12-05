// src/app/pages/CRM/leads/crm-data.service.ts

import { Injectable } from '@angular/core';
import { Observable, catchError, map, of } from 'rxjs';
import { CrmProduct } from '../CRM.service';
import { OpportunityContactRoleApiService, contactRoleSaveError } from '../opportunities/opportunity-contact-role-api.service';
export { CrmProduct };

export interface CrmOpportunity {
  id: string;
  name: string;
  accountName: string;
  stage: string;
  closeDate: string;
  ownerAlias: string;
  /** The owner's user id (assignTo); ownerAlias is their name. */
  ownerId?: string;
  amount?: number;
  /** What the amount is in: the main quotation's currency; none on a deal without one. */
  currencyCode?: string;
  probability?: number;
  type?: string;
  leadSource?: string;
  description?: string;
  convertedFromLeadId?: string;
  /** When the server created it (its createdAt); null when it sent none. */
  createdDate: Date | null;
  /** Who created the record, as a name to show. */
  createdBy?: string;
  selected?: boolean;
  pricebookId?: string;
  lineItems?: OpportunityLineItem[];
  /** The deal's account (accountName is its name). */
  accountId?: string;
  /** A server opportunity's OpportunityTypes id; `type` holds its name. */
  opportunityTypeId?: string;
  /** The Marketing Campaign this deal is attributed to (Opportunity.PrimaryCampaignId); its name is read from the campaigns. */
  primaryCampaignId?: string;
  /** Why a Closed Lost deal was lost (the server's closedLostCase). */
  lostReason?: string;
}

export interface CrmPricebook {
  id: string;
  name: string;
  isActive: boolean;
  isStandard: boolean;
  description?: string;
  currency?: string;
  /** Validity window, as a local date-time string ("2026-10-07T09:00"); either end may be open. */
  validFrom?: string | null;
  validTo?: string | null;
}

export interface CrmPricebookEntry {
  id: string;
  pricebookId: string;
  productId: string;
  productName: string;
  productCode: string;
  listPrice: number;
  isActive: boolean;
  useStandardPrice?: boolean;
}

export interface OpportunityLineItem {
  id: string;
  opportunityId: string;
  pricebookEntryId: string;
  productId: string;
  productName: string;
  productCode: string;
  productFamily: string;
  quantity: number;
  unitPrice: number;
  discount: number;
  totalPrice: number;
  description: string;
  isPendingApproval?: boolean;
}

export interface OpportunityContactRole {
  id: string;
  opportunityId: string;
  contactId: string;
  contactName: string;
  role: string;
  isPrimary: boolean;
}

/**
 * A few CRM rules. Nothing is kept on this device: leads, contacts, accounts and opportunities are the server's
 * (LeadsService, ContactService, AccountsService, OpportnitiesService), and so is what hangs off them, read by the
 * screen that shows it: products and price books (CatalogService), quotes and their lines, a deal's products and
 * contact roles (QuoteApiService, OpportunityProductApiService, OpportunityContactRoleApiService), orders and invoices
 * (OrderApiService, InvoiceApiService), cases (CaseApiService...), labels and list views (LabelApiService,
 * ListViewService), campaigns and their members (CampaignApiService), notes and files (RecordAttachmentsService),
 * activity timelines (RecordTimelineService) and change history (RecordHistoryService).
 */
@Injectable({ providedIn: 'root' })
export class CrmDataService {

  constructor(
    // A converted lead's contact becomes its deal's primary contact role on the server (applyLeadConversion).
    // Optional so the specs that `new CrmDataService(...)` manually without DI keep working.
    private contactRoleApi?: OpportunityContactRoleApiService,
  ) { }

  // ── Contact Roles ───────────────────────────────────────────────
  // The roles themselves are the server's (OpportunityContactRoleApiService); these are the roles a contact can play.
  readonly contactRoleOptions = [
    'Decision Maker', 'Economic Buyer', 'Economic Decision Maker',
    'Business User', 'Technical Buyer', 'Influencer', 'Evaluator',
  ];

  /**
   * What a converted lead leaves for the records it became: the contact becomes the opportunity's primary contact
   * role on the server, unless it already has a role there. (The server gives the contact the lead's campaign
   * memberships itself, ConvLeadToOpport.) Emits why the contact role was not saved, or '' when it was (or was not
   * needed).
   */
  applyLeadConversion(_leadId: string, records: { contactId?: string; opportunityId?: string }, contactName: string): Observable<string> {
    const { contactId, opportunityId } = records;
    if (!contactId || !opportunityId || !this.contactRoleApi) { return of(''); }
    return this.contactRoleApi.ensurePrimary(opportunityId, contactId, contactName).pipe(
      map(() => ''),
      catchError(err => of(contactRoleSaveError(err, 'The contact was not made the opportunity\'s primary contact.'))),
    );
  }
}
