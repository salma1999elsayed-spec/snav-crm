# CRM Business Rules & Domain Map

**Status:** Derived entirely from discovery/audit of the existing frontend codebase (no backend, API spec, or product documentation was available). No application source code was modified to produce this document.
**Classification key:**
- **CONFIRMED** — explicitly supported by code/configuration/API call/model definition.
- **INFERRED** — appears to be intended behavior, but not explicitly enforced or verified in code.
- **UNKNOWN** — cannot be determined from the current codebase (frequently because the real logic lives server-side, outside this repo).

Never treat an INFERRED or UNKNOWN item as a confirmed requirement without validating against the backend or the product owner.

---

## 1. CRM Domain Map

Entities found in the codebase, with how real their implementation is:

| Entity | Modeled as | Backend-wired? | Status |
|---|---|---|---|
| **Lead** | `leads/leads.ts` (typed interface) | **Yes** — `LeadsService` uses real `HttpClient` calls | Real |
| **Account** | `CrmAccount` (`crm-data.service.ts`) | No — in-memory `BehaviorSubject` only | Mock |
| **Contact** | `CrmContact` (`crm-data.service.ts`) | No — in-memory only | Mock |
| **Opportunity** | `CrmOpportunity` (`crm-data.service.ts`), duplicated in an orphaned folder | No — in-memory only | Mock |
| **Campaign** | `CrmCampaignNote/Attachment/Member` (`crm-data.service.ts`) | No — in-memory only | Mock |
| **Meeting** | `view-edit-meetings.component.ts` (form model) | UNKNOWN — not traced to an HTTP call in this pass | Partial/UNKNOWN |
| **Activity / Task** | `Activity` interface embedded per-detail-component; `'task'` is one `type` value alongside `'call'`, `'email'`, `'meeting'` | No — component-local mock arrays | Mock; not a first-class entity |
| **Quote** | `CrmQuote` (`crm-data.service.ts`) | No | Modeled only, unverified functionality |
| **Case** | `CrmCase` (`crm-data.service.ts`) | No | Modeled only, unverified functionality |
| **Pricebook / PricebookEntry** | `CrmPricebook`, `CrmPricebookEntry` (`crm-data.service.ts`) | No | Modeled only, unverified functionality |
| **Product** | `CrmProduct` (re-exported from `CRM.service.ts`) | UNKNOWN | Depth unverified |
| **Queue / Label** | `CrmQueue`, `CrmLabel` (`crm-data.service.ts`) | No | Modeled only, unverified functionality |
| **User / Permission** | `permission.service.ts` (`CRM_PERMISSIONS` catalog) | Partial — permission *keys* exist; enforcement is UI-only | Real catalog, frontend-only enforcement |
| **Marketing / Inbox** | Routed feature areas | UNKNOWN | Not deep-dived in this pass |

**Critical context**: `crm-data.service.ts` (1,354 lines) — the file holding Account, Contact, Opportunity, Quote, Case, Pricebook, Campaign-member, and Queue models — contains **zero `HttpClient` calls**. Everything in that file is `BehaviorSubject`-backed, in-memory, non-persistent. Only `Lead` (via `leads.service.ts`) is confirmed to talk to a real backend.

---

## 2. Entity Relationships

```
Lead ──(convert)──> Account (new or existing)
Lead ──(convert)──> Contact (new or existing, convertedFromLeadId ← Lead.id)
Lead ──(convert, optional)──> Opportunity (new or existing, convertedFromLeadId ← Lead.id)

Account ──(self-referential, 1:N)──> Account            [parentAccountId]
Account <──(name-string match, NOT a real FK)── Contact, Opportunity, Case   [accountName]

Opportunity ──(1:N)──> OpportunityLineItem
Opportunity ──(1:N)──> OpportunityContactRole            [contactId — real FK]
Opportunity <── Quote                                    [opportunityId, interface-level only]

Campaign ──(1:N)──> CrmCampaignMember, CrmCampaignNote, CrmCampaignAttachment

Meeting ──(required)──> Contact                          [contactId]

Task ⊂ Activity.type  (sub-type, not a standalone entity)
       └── embedded per Lead / Account / Contact / Opportunity detail view

Pricebook ──(1:N)──> PricebookEntry ──> Product
```

---

## 3. Business Rules by Domain

### 3.1 Lead

| Rule | Status | Evidence |
|---|---|---|
| Lead has fields: `id, description, arabicDescription, amount, currency, expectedCloseDate, note, account, status, type, leadSources, leadType, assignTo` | **CONFIRMED** | `leads/leads.ts:1-14` |
| Lead states are exactly: `Unqualified`, `Qualified`, `Contracted`, `Open` | **CONFIRMED** | `leads.service.ts:90-92`, `getState()` |
| "Contracted" is a typo for "Contacted" | **INFERRED** | Naming pattern only; not verified against backend |
| Lead type restricted to: `Government`, `Private`, `Both` | **CONFIRMED** | `leads.service.ts:81` |
| Lead source restricted to 11 fixed values (Advertisement, Employee Referral, External Referral, Partner, Public Relations, Seminar-Internal, Seminar-Partner, Trade Show, Web, Word of Mouth, Other) | **CONFIRMED** | `leads.service.ts:83-89` |
| Lead type/source lists are hardcoded client-side, not backend-driven | **CONFIRMED** | Same locations — `of([...])`, no HTTP call |
| Lead has both a `type` and a `leadType` field, and a `leadSources` (plural) field | **CONFIRMED (existence)** / meaning **UNKNOWN** | `leads.ts:11,13` — whether these map to distinct backend concepts is undetermined |
| `changeState()` and `convert()`/`moveDataLeads()` are real backend endpoints | **CONFIRMED** | `POST .../Leads/ChangeLeadState`, `POST .../Leads/ConvLeadToOpport` — `leads.service.ts` |
| The UI a user can actually reach for "convert lead" does **not** call the backend — it only mutates in-memory mock state | **CONFIRMED** | See §3.7 Lead Conversion below |
| `lead-detail.component.ts`'s notion of "converted" only checks `status === 'Qualified'`/`'Unqualified'` — a 2-state simplification of the service's 4-state list | **CONFIRMED** | `lead-detail.component.ts:512-513` |

### 3.2 Account

| Rule | Status | Evidence |
|---|---|---|
| Account fields include: `id, name, phone, website, industry, type, billing*/shipping* address, annualRevenue, employees, description, owner, parentAccountId, rating, convertedFromLeadId, createdDate` | **CONFIRMED** | `crm-data.service.ts:44-69` |
| Accounts support parent/child hierarchy via `parentAccountId` | **CONFIRMED** | `crm-data.service.ts:65`, enforced in `account-detail.component.ts:293` |
| `rating` (Hot/Warm/Cold) exists on Account | **CONFIRMED (field exists)** | `crm-data.service.ts:66` — usage elsewhere not traced in this pass |
| Related Opportunities/Contacts/Cases for an Account are resolved by **case-insensitive name-string match on `accountName`**, not by `accountId` | **CONFIRMED** | `account-detail.component.ts:226,231,236` |
| Account created during Lead conversion is stamped `convertedFromLeadId` | **CONFIRMED** | `crm-data.service.ts:67`, `convertLead()` body lines 1137-1155 |
| Account data persists to a real backend | **CONFIRMED FALSE** | `crm-data.service.ts` has zero `HttpClient` calls |

### 3.3 Contact

| Rule | Status | Evidence |
|---|---|---|
| Contact fields include: `id, salutation, firstName, lastName, accountName, phone, email, title, description, mailing* address, leadSource, owner, status?, convertedFromLeadId?, createdDate` | **CONFIRMED** | `crm-data.service.ts:7-27` |
| Contact status is restricted to `'Active' \| 'Left Company'` (when set) | **CONFIRMED (type-level)** | `crm-data.service.ts:24` — optional field, not confirmed as always populated |
| Contact links to Account by **name string** (`accountName`), not `accountId` | **CONFIRMED** | Same as Account section above; also `contact-detail.component.ts:283,288,296` |
| Contact created during Lead conversion is stamped `convertedFromLeadId` | **CONFIRMED** | `crm-data.service.ts:1173-1192` |
| Meeting requires a linked Contact | **CONFIRMED** | `view-edit-meetings.component.ts:52,114,177` — required `contactId` field |

### 3.4 Opportunity

| Rule | Status | Evidence |
|---|---|---|
| Opportunity fields include: `id, name, accountName, stage, closeDate, ownerAlias, amount?, probability?, type?, leadSource?, description?, convertedFromLeadId?, createdDate, pricebookId?, lineItems?` | **CONFIRMED** | `crm-data.service.ts:71-88` |
| Opportunity links to Account by **name string**, not `accountId` | **CONFIRMED** | `crm-data.service.ts:74`, `account-detail.component.ts:231` |
| Opportunity supports line items (`OpportunityLineItem`) with real ID-based FKs (`opportunityId`, `pricebookEntryId`, `productId`) | **CONFIRMED** | `crm-data.service.ts:112-125` |
| Opportunity supports contact roles (`OpportunityContactRole`) with real ID-based FKs (`opportunityId`, `contactId`) and a primary-contact flag | **CONFIRMED** | `crm-data.service.ts:141-148` |
| New opportunity created during conversion defaults to `stage: 'Prospecting'`, `probability: 10`, `closeDate` = today + 30 days | **CONFIRMED** | `crm-data.service.ts:1210-1223` |
| Opportunity is duplicated at the model level (`opportunities-list/opportunities-list.component.ts` has its own `Opportunity` interface, separate from `crm-data.service.ts`'s `CrmOpportunity`, and separate from a second copy in the orphaned `pages/CRM/opportunities-list/`) | **CONFIRMED** | grep for `export interface Opportunity` |
| Quote relates to Opportunity via `opportunityId` | **INFERRED** | Field naming only (`CrmQuote.opportunityId`, `crm-data.service.ts:164`); no service method confirming this link is exercised |

### 3.5 Campaign

| Rule | Status | Evidence |
|---|---|---|
| Campaign has notes, attachments, and members as sub-entities (`CrmCampaignNote`, `CrmCampaignAttachment`, `CrmCampaignMember`) | **CONFIRMED** | `crm-data.service.ts:187-214` |
| Campaigns support a hierarchy view (`campaign-hierarchy` component) | **CONFIRMED (UI exists)** | routed component; whether it reflects a real parent/child data model was **not verified** in this pass — **UNKNOWN** |

### 3.6 Task / Activity / Meeting

| Rule | Status | Evidence |
|---|---|---|
| Task is **not** a standalone entity — it is one value of `Activity.type` (`'call' \| 'email' \| 'task' \| 'meeting'`) | **CONFIRMED** | `Activity` interface duplicated per-detail-component, e.g. `lead-detail.component.ts` |
| Activities are embedded/local to each detail screen rather than a shared, centrally-fetched entity | **CONFIRMED** | Same interface re-declared independently in `lead-detail`, `account-detail`, `contact-detail`, `opportunity-detail` |
| Meeting requires a Contact (`contactId`), but has no direct `leadId`/`accountId`/`opportunityId` field | **CONFIRMED** | `view-edit-meetings.component.ts:52,114,177` — absence confirmed by inspecting the full form model |
| Calendar events can polymorphically relate to any entity via `relatedTo` + `relatedType` (e.g. `relatedType: 'opportunity'`) | **INFERRED** | Pattern only observed in hardcoded mock literals, `calendar.component.ts:40,44` — whether a real backend schema mirrors this is unconfirmed |

### 3.7 Lead Conversion (the central workflow)

This is the most important — and most inconsistent — business process in the codebase. Three separate implementations exist:

| # | Component | Reachable in UI? | Talks to real backend? | Status |
|---|---|---|---|---|
| 1 | `LeadConvertComponent` (`leads/lead-convert/`) | **Yes** — routed at `leads/convert/:id` | **No** | **CONFIRMED non-functional stub**: hardcoded fake data (`leadName = 'Mr. Mohammad Ali'`, `accountName = 'Gulf Metal'`); `onConvert()` only `console.log`s and navigates away |
| 2 | `ConvertToOpportunityComponent` (`leads/convert-to-opportunity/`) | **No** — orphaned | **Yes** — calls `LeadsService.convert()` → real `POST .../Leads/ConvLeadToOpport` | **CONFIRMED dead code**: `leads.component.ts:46` declares `@ViewChild('convertDialog')` but `leads.component.html` has no matching `#convertDialog` anywhere — the ViewChild can never resolve |
| 3 | `CrmDataService.convertLead()` | **Yes** — called from `lead-list.component.ts:728` and `lead-detail.component.ts:428` | **No** — pure in-memory mutation | **CONFIRMED**: the actual reachable conversion logic; well-built (new-or-existing Account/Contact/Opportunity, validation, error handling) but does not persist |

**Net rule (CONFIRMED)**: as implemented today, a user converting a lead through the reachable UI does **not** persist that conversion to any backend. The one path wired to the real API is unreachable. Anyone relying on "lead conversion updates the CRM backend" as a requirement should treat that as **false**, not merely unconfirmed.

**Supporting/derived rules**:
- Conversion can create-or-link Account, Contact, and (optionally) Opportunity independently, each via a `new`/`existing` mode — **CONFIRMED**, `ConvertLeadParams` shape, `crm-data.service.ts:28-42`.
- Post-conversion, the (mock) Lead is marked `isConverted: true, status: 'Qualified'` — **CONFIRMED**, `crm-data.service.ts:1230-1233`. Note this mock Lead store (`private _leads: any[]`, line 987) is untyped and diverges from the real `leads.ts` interface — it carries fields (`isConverted`) that don't exist there.
- `CrmDataService.applyConversion()` appears designed to reconcile a **real** backend conversion response into the mock store (its first parameter is a wholly unused `_apiResponse: any`) — **INFERRED** intent, based on the signature; it has zero live call sites, so this bridge was never completed.

### 3.8 Permissions

| Rule | Status | Evidence |
|---|---|---|
| A structured permission-key catalog (`CRM_PERMISSIONS`) exists, covering CRM actions | **CONFIRMED** | `permission.service.ts` |
| Permission checks (`PermissionDirective`, `*appPermission`) only show/hide template content | **CONFIRMED** | `permission.directive.ts:34` calls `GNavAuthService.IsGranted()`, conditionally renders — does not block navigation or API calls |
| No route is protected by a permission or auth guard | **CONFIRMED** | repo-wide grep for `canActivate`/`CanActivate`/`Guard` → zero matches |
| The backend independently re-validates these same permission keys per request | **UNKNOWN** | Cannot be determined from a frontend-only repo; if false, the frontend directive is the only authorization boundary that exists |

### 3.9 Product / Pricebook / Quote / Case / Queue

| Rule | Status | Evidence |
|---|---|---|
| These entities are fully modeled as TypeScript interfaces with realistic CRM shapes (comparable to a Salesforce-style data model) | **CONFIRMED** | `crm-data.service.ts:90-186, 215-224` |
| Any of them are wired to a real backend or exercised by a real user flow | **UNKNOWN** | No `HttpClient` usage in `crm-data.service.ts`; no confirmed call sites traced for these specific entities in this pass |

---

## 4. Rules Explicitly NOT Confirmed (do not build on these without verification)

- The real backend Lead DTO shape matching what the mock conversion path assumes (`company`, `firstName`, `lastName` fields) — the typed `leads.ts` interface has none of these fields, making this **likely false**, but unverified.
- What the real `ConvLeadToOpport` backend endpoint actually does — creates what records, links them how, and what it does to the source Lead's status.
- Whether Quote/Case/Pricebook/Queue have any backend counterpart at all.
- Whether Campaign hierarchy reflects a real parent/child data model or is UI-only.
- Whether the calendar's polymorphic `relatedTo`/`relatedType` association reflects a real backend schema.
- Whether the backend enforces `CRM_PERMISSIONS` independently of the frontend directive.

---

*This document is a business-rules extraction from the broader technical audit in `DISCOVERY_REPORT.md`. No application source code was modified to produce it.*
