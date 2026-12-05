# CRM BFF — Backend Specification: Missing Entities & Contract Hardening

**Status:** Draft for backend/BFF team review
**Source of truth checked against:** live `swagger.json` at
`https://staging.stage.snav.ai/api/default/swagger/CRM/swagger.json` (345 paths / 73 schemas, pulled 2026-09-15)
**Companion artifact:** `docs/CRM BFF Aggregator for Web Clients.postman_collection.json` — note that collection currently exercises Quotes/Orders/Cases/Campaigns endpoints that **do not exist** in the live spec (see §1). Treat this document, not that collection, as the target contract until the endpoints below are built.
**Update (2026-09-16):** extended with six more entities found in a follow-up audit — Invoices, Payments, Opportunity Line Items, Currencies, Calendar Events and Account Audit History (§1.7–§1.12) — none of which have a backend counterpart either. Phasing table updated accordingly (P6–P11).

## 0. Why this document exists

The Angular CRM frontend (`src/app/pages/CRM/**`) implements a full Salesforce-parity feature set. Thirteen of its entities — **Quotes, Quote Line Items, Orders, Invoices, Payments, Cases, Campaigns, Products, Price Books, Opportunity Line Items, Currencies, Calendar Events, Account Audit History** (plus a proposed Knowledge Base with no frontend counterpart at all) — have no backend counterpart today. Every one of their model files already says so explicitly, e.g.:

```ts
// src/app/pages/CRM/price-books/price-book.models.ts
// NOTE ON PERSISTENCE: the CRM Swagger has no Products, PriceBooks or PriceBookEntries path
// or schema. Everything here is therefore a frontend-owned collection that CrmDataService
// persists through LocalOverlayService, so it survives a reload in this browser.
// PriceBookService is the single seam to replace when those endpoints exist; no component
// talks to the store directly.
```

Each service listed in §1 already names itself as "the seam to replace" — the frontend was deliberately built so swapping `localStorage` for real HTTP calls is a contained change once these endpoints exist. This spec defines the contract those endpoints need to satisfy.

Separately, auditing the 26 entities that *do* exist today surfaced three cross-cutting contract defects (§2–§4) that also caused a real production bug (a Lead→Opportunity conversion 500 traced to `CreateOpportunityRequest` never declaring `accountId`/`opportunityStageId` as required). Those fixes apply to every entity, new and existing, and should ship first — they're low effort and de-risk everything built on top.

## Priority / phasing

| Phase | Scope | Why first |
|---|---|---|
| **P0** | §2 Gateway validation, §3 Explicit responses, §4 Schema/namespace cleanup | Fixes a live bug class, zero new entities, applies uniformly via existing scaffolding/generator |
| **P1** | Products, Price Books, Price Book Entries | Quotes/Orders/Opportunity line items all reference these — nothing else can go live first |
| **P2** | Quotes, Quote Line Items | Depends on P1 |
| **P3** | Orders, Order Items | Depends on P1/P2 (an Order is created from an accepted Quote) |
| **P4** | Cases, Case Activities | Independent of P1–P3, can run in parallel with any of them |
| **P5** | Campaigns, Campaign Members, Campaign Notes/Attachments | Independent, can run in parallel |
| **P6** | Invoices, Payments | Depends on P3 (an invoice is generated from an activated/fulfilled Order) |
| **P7** | Opportunity Line Items | Independent of P1–P6; referenced in passing by §1.3/§1.4 but never itself specified until now |
| **P8** | Currencies (lookup) | Independent, smallest win — unblocks removing 4 hardcoded GUID stubs (`leads.service.ts`, `meetings.service.ts`, `department.service.ts`, `Users.service.ts`) with just the generic `lookup/all` endpoint |
| **P9** | Calendar Events | Independent — currently the only frontend-owned module with **no** persistence at all, not even local |
| **P10** | Account Audit History | Independent, low complexity, append-only |
| **P11** | Knowledge Base | Independent, lowest priority — no existing frontend model to build against; needs product/design input before backend work starts |

---

## 1. Missing entities: endpoints & DTOs

All six follow the same generic scaffold already generated for every existing entity (`POST /v1`, `PUT /v1`, `POST /v1/form`, `PUT /v1/form`, `GET /v1/{id}`, `DELETE /v1/{id}`, `GET /v1/lookup/{id}`, `POST /v1/all`, `POST /v1/page`, `POST /v1/lookup/all`, `POST /v1/lookup/page`, `POST /v1/getallbyids`, `POST /v1/lookup/getallbyids`, `POST /v1/ImportExcel`, `GET|POST /v1/Query/Config`, `POST /v1/CustomQueryConfig`) — reuse that generator/template as-is. Only the **DTO fields**, **entity-specific action endpoints**, and **required-field list** are new; they're specified per entity below. Field names match the frontend's existing model files exactly so the eventual service swap is a pure plumbing change, not a remapping exercise.

### 1.1 Products

Frontend seam: `src/app/pages/CRM/products/product.service.ts`, `product.models.ts`.

**`CreateProductRequest` / `UpdateProductRequest`**

| Field | Type | Required | Notes |
|---|---|---|---|
| `id` | guid | (Update only) | |
| `name` | string | **yes** | |
| `code` | string | **yes** | Unique per tenant |
| `family` | string | no | Free text today; see open question below |
| `description` | string | no | |
| `isActive` | boolean | **yes** | Default `true` |
| `standardPrice` | decimal | no | Convenience denormalization of the Standard Price Book's entry for this product |
| `sku` | string | no | |

**Open question for backend:** `family` is currently a frontend-only picklist (`Hardware / Software / Services / Subscriptions / Training / Support`, `product.models.ts:35-42`) with no backend-owned lookup entity. Recommend a `ProductFamilies` lookup entity mirroring the existing `AccountTypes`/`OpportunityTypes` pattern rather than a free-text column, so it's tenant-configurable like every other picklist in this system.

### 1.2 Price Books & Price Book Entries

Frontend seam: `src/app/pages/CRM/price-books/price-book.service.ts`, `price-book.models.ts`.

**`CreatePriceBookRequest` / `UpdatePriceBookRequest`**

| Field | Type | Required | Notes |
|---|---|---|---|
| `id` | guid | (Update only) | |
| `name` | string | **yes** | |
| `description` | string | no | |
| `isActive` | boolean | **yes** | Default `true` |
| `isStandard` | boolean | **yes**, server-set | Exactly one row per tenant may carry `true`; enforce server-side, reject a second `Create` with `isStandard: true`. Frontend already treats this as immutable/undeletable — mirror that constraint server-side, don't rely on the client. |

**`CreatePriceBookEntryRequest` / `UpdatePriceBookEntryRequest`**

| Field | Type | Required | Notes |
|---|---|---|---|
| `id` | guid | (Update only) | |
| `priceBookId` | guid | **yes** | ⚠️ use this exact camelCase spelling — the frontend's own in-memory store spells it `pricebookId` and `PriceBookService` has to translate between the two today (`price-book.models.ts:5-7`); a fresh backend contract should just get this right so there's nothing to translate |
| `productId` | guid | **yes** | |
| `listPrice` | decimal | **yes** | |
| `useStandardPrice` | boolean | **yes** | When true, `listPrice` is inherited from the Standard Price Book entry for the same product — decide server- vs client-side computed, but pick one and document it |
| `isActive` | boolean | **yes** | Default `true` |

**Business rule to enforce server-side** (currently only enforced client-side in `opportunities/price-books/price-books.component.ts`): a product needs a Standard Price Book entry before it can be added to any non-standard price book. Reject `Create`/`Update` on a non-standard `PriceBookEntry` if the referenced product has no standard-book entry, with a 400 naming the rule — don't let this become another silent-NRE class of bug.

### 1.3 Quotes & Quote Line Items

Frontend seam: `src/app/pages/CRM/quotes/quote.service.ts`, `quote.models.ts`.

**`CreateQuoteRequest` / `UpdateQuoteRequest`**

| Field | Type | Required | Notes |
|---|---|---|---|
| `id` | guid | (Update only) | |
| `quoteNumber` | string | server-generated | Sequential, e.g. `QT-1001`, never reused |
| `name` | string | **yes** | |
| `opportunityId` | guid | **yes** | |
| `accountId` | guid | **yes** | Inherited from the opportunity at create time |
| `priceBookId` | guid | **yes** | Inherited from the opportunity; reject create if the opportunity has none (`PRICE_BOOK_REQUIRED`, matching the frontend's existing `QuoteFailureCode`) |
| `currency` | string(3) | **yes** | ISO 4217, from the price book |
| `status` | string | **yes** | Enum: `Draft, In Review, Approved, Presented, Accepted, Rejected` — recommend a `QuoteStatuses` lookup entity, same pattern as `LeadStates`/`OpportunityStages` |
| `expirationDate` | timestamp, nullable | no | |
| `billingAddress` | string | no | |
| `shippingAddress` | string | no | |
| `termsConditions` | string | no | |
| `description` | string | no | |

Server-computed, not client-writable: `subtotal`, `discount`, `grandTotal` (derive from line items — see §2, this is exactly the kind of value that should never trust a client-supplied number).

**`POST /v1/ChangeQuoteState`** (mirrors the existing `ChangeLeadState`/`ChangeOpportunityState` pattern) — body `{ id, quoteStateId }`, enforces the status transition rules the frontend currently enforces alone.

**`POST /v1/{id}/Sync`** — toggles `isSyncing`. Business rule already implemented client-side and must be preserved: **at most one quote per opportunity may have `isSyncing: true`**; setting one quote's sync on must atomically turn any sibling quote's off, and while a quote is syncing, its `grandTotal` and line items are what the linked Opportunity (and, once built, its Order — see §1.4) mirror. This is the exact mechanism the frontend's `OrderService.syncOrderFromQuote()` seam expects to call into once real.

**`CreateQuoteLineItemRequest` / `UpdateQuoteLineItemRequest`** (own scaffold, same generic template)

| Field | Type | Required | Notes |
|---|---|---|---|
| `id` | guid | (Update only) | |
| `quoteId` | guid | **yes** | |
| `priceBookEntryId` | guid | **yes** | Must belong to the quote's `priceBookId` — reject cross-price-book entries server-side |
| `quantity` | int | **yes**, `> 0` | |
| `unitPrice` | decimal | **yes** | Defaults to the price book entry's `listPrice` client-side today; validate `>= 0` server-side |
| `discount` | decimal | **yes** | `0–100` |

`totalPrice` is server-computed (`quantity × unitPrice × (1 − discount/100)`), never client-writable — see §2.

### 1.4 Orders & Order Items

Frontend seam: `src/app/pages/CRM/orders/order.service.ts`, `order.models.ts`.

**`CreateOrderRequest` / `UpdateOrderRequest`**

| Field | Type | Required | Notes |
|---|---|---|---|
| `id` | guid | (Update only) | |
| `orderNumber` | string | server-generated | Sequential, e.g. `ORD-1001` |
| `opportunityId` | guid | **yes** | |
| `accountId` | guid | **yes** | |
| `quoteId` | guid, nullable | no | The accepted quote the order was created from |
| `priceBookId` | guid | **yes** | |
| `currency` | string(3) | **yes** | |
| `status` | string | **yes** | Enum: `Draft, Activated, Fulfilled, Cancelled` — lookup entity, same reasoning as Quote status |

Server-computed: `totalAmount` (sum of item totals). Business rule already enforced client-side that must move server-side: **an order's items are fixed at creation** — reject any write to `items` on an existing Order once created (only status transitions and the sync-from-quote path in §1.3 may change totals, and that path replaces the item set wholesale rather than patching it).

Reject `Create` when:
- the opportunity is not in a "Closed Won"-equivalent stage (`OPPORTUNITY_NOT_WON`)
- the source quote's status is not `Accepted` (`QUOTE_NOT_ACCEPTED`)
- there are no line items to copy (`NO_PRODUCTS`)
- an open (non-cancelled) order already exists for this opportunity (`ORDER_EXISTS`, return the existing order's id so the client can link to it — the frontend's `OrderFailureCode` already has an `existingId` field reserved for exactly this)

**`POST /v1/ChangeOrderState`** — body `{ id, orderStateId }`, transitions `Draft → Activated → Fulfilled`, or `→ Cancelled` from `Draft`/`Activated`. Reject any further transition once `Fulfilled` or once an Invoice exists against the order (`ORDER_INVOICED` — see the note on Invoices below).

**`CreateOrderItemRequest` / `UpdateOrderItemRequest`** — same shape as Quote Line Item (`orderId`, `productId`, `priceBookEntryId`, `quantity`, `unitPrice`, `discount`), server-computed `totalPrice`. Per the "items fixed at creation" rule above, expose `Update`/`Delete` on this entity only to the order-creation transaction itself, not as a general-purpose endpoint components can call directly.

**Note — Invoices:** `FulfillmentStore` (the frontend store backing Orders) also holds Invoices with the same "no backend" status. This spec covers Orders only per the current ask; flag Invoices as a likely P3.5 follow-up rather than silently deferring it indefinitely.

### 1.5 Cases & Case Activities

Frontend seam: `src/app/pages/CRM/leads/crm-data.service.ts` (`CrmCase`, `CaseActivityRecord` interfaces — Cases have no dedicated service file yet; they're inline in the shared store, another sign this was always meant to be swapped out as a unit).

**`CreateCaseRequest` / `UpdateCaseRequest`**

| Field | Type | Required | Notes |
|---|---|---|---|
| `id` | guid | (Update only) | |
| `caseNumber` | string | server-generated | |
| `subject` | string | **yes** | |
| `accountId` | guid | **yes** | The audit that produced this spec (§2) found `AccountId`/similar FK fields undeclared as required across the board — don't repeat that here, a Case with no Account is meaningless |
| `contactId` | guid, nullable | no | |
| `status` | string | **yes** | Enum lookup, same pattern as above |
| `priority` | string | **yes** | Enum lookup |
| `origin` | string | no | |
| `resolution` | string | no | |
| `description` | string | no | |
| `ownerType` | string | no | `user` \| `queue` |
| `owner` | string | **yes** | |

**Validation rule to move server-side** (currently duplicated three ways client-side — component, service.component.html disabled-check, and `crm-data.service.ts`'s own `updateCase`, per the earlier codebase audit): **a Case cannot transition to a closed status without a non-empty `resolution`.** Enforce this once, in the DTO validation/state-transition endpoint, so the three client-side copies can collapse to one server-trusted check instead of three independent guesses.

**`CreateCaseActivityRequest`** (own scaffold; read/list only otherwise — activities are an append-only log, no `Update`)

| Field | Type | Required | Notes |
|---|---|---|---|
| `id` | guid | server-generated | |
| `caseId` | guid | **yes** | |
| `type` | string | **yes** | Enum: `Email, Call, Task` |
| `subject` | string | **yes** | |
| `body` | string | no | |
| `toEmail` | string | no | Only meaningful when `type = Email` |
| `date` | timestamp | server-set | |
| `author` | string | server-set from the authenticated user, not client-supplied |

Creating a Case Activity must update the parent Case's `lastModifiedDate` in the same transaction — this exact behavior already exists client-side (`crm-data.service.ts`'s `addCaseActivity`) and needs to survive the move server-side.

### 1.6 Campaigns, Campaign Members, Notes & Attachments

Frontend seam: `src/app/pages/CRM/leads/crm-data.service.ts` (inline, same situation as Cases) + `src/app/pages/CRM/campaigns/**` components.

**`CreateCampaignRequest` / `UpdateCampaignRequest`**

| Field | Type | Required | Notes |
|---|---|---|---|
| `id` | guid | (Update only) | |
| `name` | string | **yes** | |
| `type` | string | no | Free text today; candidate for a lookup entity like Product Family above |
| `status` | string | **yes** | e.g. `Planned` (default), plus whatever the tenant configures |
| `startDate` | timestamp, nullable | no | |
| `endDate` | timestamp, nullable | no | |
| `budgetedCost` | decimal | no | |
| `actualCost` | decimal | no | |
| `expectedRevenue` | decimal | no | |
| `parentCampaignId` | guid, nullable | no | Self-referential, for the campaign hierarchy view |
| `description` | string | no | |

**`CreateCampaignMemberRequest`** (own scaffold)

| Field | Type | Required | Notes |
|---|---|---|---|
| `id` | guid | server-generated | |
| `campaignId` | guid | **yes** | |
| `contactId` | guid | **yes** | Despite the name, this references either a Lead or a Contact — see `memberType` |
| `memberType` | string | **yes** | Enum: `Lead, Contact` |
| `status` | string | **yes** | Member-level status (e.g. `Sent`, `Responded`) |
| `addedDate` | timestamp | server-set | |

Enforce uniqueness server-side on `(campaignId, contactId)` — the frontend currently de-dupes client-side only (`crm-data.service.ts`'s `addCampaignMember`), which is exactly the kind of constraint a second client/integration would silently violate.

**Open question for backend, before building these as bespoke entities:** Campaign Notes and Campaign Attachments (`CrmCampaignNote`, `CrmCampaignAttachment`) are generic "a note/file attached to a record" concepts. If this platform already has (or is planning) a shared Notes/Attachments service used across other modules, Campaigns should hook into that instead of getting its own one-off `CampaignNotes`/`CampaignAttachments` entities — please confirm before this becomes six new entities instead of five.

### 1.7 Invoices & Payments

Frontend seam: `src/app/pages/CRM/invoices/invoice.service.ts`, `invoice.models.ts`. Depends on P3 (Orders) — an invoice is generated from an activated/fulfilled Order, the same way an Order is generated from an accepted Quote.

**`CreateInvoiceRequest` / `UpdateInvoiceRequest`**

| Field | Type | Required | Notes |
|---|---|---|---|
| `id` | guid | (Update only) | |
| `invoiceNumber` | string | server-generated | Sequential, e.g. `INV-1001`, never reused |
| `orderId` | guid | **yes** | The order being billed |
| `invoiceDate` | timestamp | no | Defaults to now |
| `dueDate` | timestamp | no | Defaults to `invoiceDate + 30 days` (`DEFAULT_PAYMENT_TERMS_DAYS`, `invoice.models.ts:23`) |

Server-computed / copied wholesale from the order at creation, never client-writable: `accountId`, `accountName`, `opportunityId`, `opportunityName`, `orderNumber`, `currency`, `totalAmount`, `items`. Same "fixed at creation" rule as Orders (§1.4) — no item-level `Update` on an existing invoice.

Server-computed on **every read**, never stored (`invoice.models.ts:9-11` is explicit that this must never go stale): `amountPaid`, `balanceDue`, `paymentStatus` (`Unpaid | Partial | Paid | Overdue` — `Overdue` when `balanceDue > 0` and `dueDate` has passed).

Reject `Create` when:
- the order's status is not `Activated` or `Fulfilled` (`ORDER_NOT_BILLABLE`, matching the frontend's existing `InvoiceFailureCode`)
- an invoice already exists for this order (`INVOICE_EXISTS`, return the existing invoice's id, same `existingId` convention as `OrderFailureCode`)

**`CreatePaymentRequest`** (own scaffold, entity: `Payments`)

| Field | Type | Required | Notes |
|---|---|---|---|
| `id` | guid | server-generated | |
| `invoiceId` | guid | **yes** | Not present on the frontend's `InvoicePayment` interface today (`invoice.models.ts:37-46`) because payments are only ever read nested under their invoice — a real `Payments` entity needs this FK added; make this frontend model update alongside the backend work |
| `amount` | decimal | **yes**, `> 0` | |
| `paymentDate` | date | **yes** | yyyy-mm-dd, when the money was received |
| `method` | string | **yes** | Enum: `Bank Transfer, Credit Card, Cash, Check, Other` |
| `reference` | string | no | |
| `recordedDate` | timestamp | server-set | When the payment was entered here, distinct from `paymentDate` |

Recording a payment must recompute the parent Invoice's `amountPaid`/`balanceDue`/`paymentStatus` (either in the same transaction, or simply by deriving them on read as above — pick one and document it, same guidance as §3). No `Update` on Payments — a financial-record correction should be a reversal, not a silent edit; expose `Delete` to void one, which must also recompute the invoice.

### 1.8 Opportunity Line Items

Frontend seam: `crm-data.service.ts`'s `OpportunityLineItem` interface (`src/app/pages/CRM/leads/crm-data.service.ts:110-123`) and `opportunities/price-books/price-books.component.ts`, which manage them today entirely client-side, persisted through `LocalOverlayService` alongside Quotes and Orders. §1.3/§1.4 above already reference `priceBookEntryId` on Quote/Order line items, but this is the entity those are ultimately sourced from on an Opportunity — closing that gap here.

**`CreateOpportunityLineItemRequest` / `UpdateOpportunityLineItemRequest`**

| Field | Type | Required | Notes |
|---|---|---|---|
| `id` | guid | (Update only) | |
| `opportunityId` | guid | **yes** | |
| `priceBookEntryId` | guid | **yes** | Must belong to the opportunity's `priceBookId` — same cross-price-book rule as Quote Line Items (§1.3) |
| `productId` | guid | **yes** | |
| `quantity` | int | **yes**, `> 0` | |
| `unitPrice` | decimal | **yes** | Defaults to the price book entry's `listPrice` client-side today; validate `>= 0` server-side |
| `discount` | decimal | **yes** | `0–100` |
| `description` | string | no | |

Server-computed, never client-writable: `totalPrice`, and the denormalized `productName`/`productCode`/`productFamily` (from the referenced product, for display).

**Business rule to move server-side once this entity exists:** an Opportunity's rolled-up `amount` should equal the sum of its line items' `totalPrice`, the same way Quote/Order totals are already server-computed above. Today that rollup (`shared/line-item-pricing.ts`'s `rollupAmount()`) runs client-side against locally-stored line items via `OpportunityOverlay`, purely because there was nowhere server-side to derive it from — once this endpoint exists, `Opportunitys.amount` should become server-computed the same way, and the client-side rollup can collapse to a display-only fallback for the (increasingly rare) opportunity with no backend line items yet.

### 1.9 Currencies (lookup)

Frontend seam: hardcoded in four places — `leads.service.ts:272-281`, `meetings.service.ts`, `department.service.ts`, `Users.service.ts` — each returning the same two currencies (SAR, USD) against two hardcoded GUIDs that don't correspond to anything real, because there is nothing to correspond to: no `Currencies` entity exists anywhere in the live 345-path spec.

**`CreateCurrencyRequest` / `UpdateCurrencyRequest`** — small, admin-managed table:

| Field | Type | Required | Notes |
|---|---|---|---|
| `id` | guid | (Update only) | |
| `code` | string(3) | **yes** | ISO 4217, e.g. `SAR` |
| `name` | string | **yes** | e.g. `Saudi Riyals` |
| `symbol` | string | no | |
| `isActive` | boolean | **yes** | Default `true` |

The only endpoint the frontend actually needs immediately is the generic `POST /v1/lookup/all` every entity already gets (same `{id, text}` shape as every other picklist) — this alone unblocks removing the four hardcoded GUID stubs above, with no other new plumbing required. Full CRUD is for tenant admin management and is lower priority than the lookup itself.

**Open question for backend:** the frontend also hardcodes a currency-conversion table client-side (`crm-data.service.ts:350-358` — USD/EGP/SAR/AED/EUR/GBP/KWD rates). Consider an optional `exchangeRateToBase` decimal field here too, so that conversion can eventually move server-side rather than staying a hardcoded frontend constant — not required for the immediate fix, but worth deciding now while the schema is being designed.

### 1.10 Calendar Events

Frontend seam: `calendar/calendar.component.ts` — `CalendarEvent` is defined and used entirely in-component. Unlike every other frontend-owned module in this document, it isn't even persisted to `LocalOverlayService` today, so a page refresh silently loses every event. No backend entity exists for this at all.

**`CreateCalendarEventRequest` / `UpdateCalendarEventRequest`**

| Field | Type | Required | Notes |
|---|---|---|---|
| `id` | guid | (Update only) | |
| `title` | string | **yes** | |
| `type` | string | **yes** | Enum: `call, meeting, task, event` |
| `date` | timestamp | **yes** | |
| `endDate` | timestamp, nullable | no | |
| `startTime` | string | **yes** | e.g. `"09:00"` — the frontend stores this as a free string today; consider a proper time type instead |
| `endTime` | string | **yes** | |
| `relatedId` | guid, nullable | no | **New field, not in the current frontend model.** Today `relatedTo`/`relatedType` only carry a display string and a type tag with no id (`calendar.component.ts:18-19`), which can't round-trip to a real record — add this alongside the backend work so the link is real, not just a label |
| `relatedType` | string, nullable | no | Enum: `opportunity, contact, account` |
| `relatedTo` | string | no | Denormalized display label; server can populate from `relatedId` + `relatedType` |
| `assignedTo` | string | **yes** | |
| `description` | string | no | |
| `status` | string | **yes** | Enum: `scheduled, completed, cancelled` |
| `location` | string | no | |
| `allDay` | boolean | no | Default `false` |
| `attendees` | string[] | no | Email addresses |
| `teamsLink` | string | no | |

Standard CRUD + `page` (filtered by date range and/or `assignedTo`) is enough — `lookup/all` is not needed since nothing else references a Calendar Event by id yet.

### 1.11 Account Audit History

Frontend seam: `accounts/account-lifecycle.service.ts`'s `AccountHistoryEntry` — currently written by the frontend itself whenever a Closed-Won deal promotes an account's type (Prospect/Lead → Active Customer), because the BFF has no account history endpoint to write to instead (`account-lifecycle.service.ts:68`).

This is an append-only audit log, not a general CRUD entity:

| Field | Type | Required | Notes |
|---|---|---|---|
| `id` | guid | server-generated | |
| `accountId` | guid | **yes** | |
| `date` | timestamp | server-set | When the entry was recorded, not client-supplied |
| `action` | string | **yes** | e.g. `"Type changed"` |
| `detail` | string | no | |

**Endpoints:** `POST /v1` (append an entry — the only write) and `POST /v1/page` (filtered by `accountId`, sorted newest first — the frontend's `historyFor()` already sorts this way, `account-lifecycle.service.ts:85-89`). No `Update` or `Delete` — an audit trail that can be edited after the fact isn't one.

Longer-term, recommend this become a server-side side effect of the account type change itself (logged automatically whenever an Account's `accountTypeId` changes, regardless of which client or workflow caused it) rather than a log entry the Angular client has to remember to write — but a client-writable endpoint is the pragmatic first step, matching how every other frontend-owned module in this document works today.

### 1.12 Knowledge Base

Unlike every other module in this document, Knowledge Base has **no existing frontend model or component to reverse-engineer** — nothing in `src/app/pages/CRM/**` references it today. What follows is a fresh proposal, not an extracted contract; treat the shape as a starting point for design discussion, not a locked spec, and confirm scope with product before building it.

**`CreateArticleRequest` / `UpdateArticleRequest`** (entity: `KnowledgeArticles`)

| Field | Type | Required | Notes |
|---|---|---|---|
| `id` | guid | (Update only) | |
| `articleNumber` | string | server-generated | e.g. `KB-1001` |
| `title` | string | **yes** | |
| `body` | string | **yes** | Rich text/HTML |
| `category` | string | no | Candidate for a lookup entity, same reasoning as Product Family (§1.1) / Campaign Type (§1.6) |
| `tags` | string[] | no | |
| `status` | string | **yes** | Enum: `Draft, Published, Archived` |
| `publishedDate` | timestamp, nullable | server-set | Set when `status` transitions to `Published` |

Server-computed: `viewCount` (incremented server-side on read, never client-writable), `createdBy` (from the authenticated user, not client-supplied).

**`POST /v1/{id}/Publish`** — transitions `Draft → Published`, sets `publishedDate`.

Standard CRUD + `page` (with `search` matching title/body, using the same `CommonGetPageReqDto.search` field every other entity's page endpoint already accepts) is enough for a first pass. `lookup/all` would support a future "link article to case" picker if/when Cases (§1.5) grows that relationship — not designed here since nothing in the frontend asks for it yet.

---

## 2. Gateway validation: required-field metadata

**This is the fix for the bug that motivated this spec.** A Lead→Opportunity conversion NullReferenceExceptioned in production because `CreateOpportunityRequest` (and every other Create/Update DTO checked) declares `"required": []` in the OpenAPI schema — nothing in the contract told any layer that `accountId` or `opportunityStageId` matter, so nothing caught a missing one before it reached business logic.

**Action:** audit every existing Create/Update request DTO and add `[Required]` (or the equivalent proto-validate / FluentValidation rule feeding into Swashbuckle's schema generation) to at minimum the foreign-key and identity fields below. This is not exhaustive — a full pass over all 26 entities is warranted — but these are the ones already known to matter:

| Entity | Field | Why |
|---|---|---|
| `Opportunitys` | `accountId` | An opportunity with no account is the exact NRE this spec exists to prevent |
| `Opportunitys` | `opportunityStageId` | Currently silently omittable; frontend has a tested fallback for "tenant has no matching stage," but a hard NRE on omission elsewhere in the same field is what triggered this audit — decide server-side whether this is truly optional and, if not, require it |
| `Contacts` | `accountId` | A contact with no account is orphaned data |
| `Contacts` | `fullName` | Currently unvalidated; also see §4's note on this DTO only having `fullName`, no first/last split |
| `Leads` | `lastName` or `company` | At least one identifying field should be enforced; today neither is |
| *(new)* every FK listed with **yes** in §1 | — | Bake this in at DTO-design time this round, don't repeat the retrofit |

Also worth doing while in this code: constrain every `*Id`/`*id` string field with `[RegularExpression(GUID_PATTERN)]` or a proper `Guid`-typed field instead of bare `string`. Today the GUID-ness of these fields is a convention the Angular client invented and self-enforces (`crm-api.contract.ts`'s `coerceContractValue('guid', ...)`) — the contract itself doesn't say so.

---

## 3. Explicit response types instead of generic `IResult`

Every one of the 449 operations in the live spec returns either the opaque `Microsoft.AspNetCore.Http.IResult` marker (no shape at all) or has no response schema whatsoever (`DELETE`, `lookup/{id}`, `Query/Config`). No consumer — human or generated client — can currently learn what any endpoint actually returns from the spec. This is why the Angular app has to hand-maintain its own request contract layer and read every response defensively (`response?.data?.items ?? []`); there is no spec-level alternative today.

**Action:** replace the blanket `IResult` return type with concrete, `[ProducesResponseType]`-annotated response models. Based on what the frontend already infers from actual response bodies at runtime, the wrapper shape appears to be:

```csharp
// Single record — GET /v1/{id}, POST /v1, PUT /v1
public class CrmApiResponse<T>
{
    public T Data { get; set; }
}

// Paged/list — POST /v1/page, /v1/all, /v1/lookup/all, /v1/lookup/page
public class CrmApiPage<T>
{
    public List<T> Items { get; set; }
    public PageInfo PageInfo { get; set; }
}
public class PageInfo
{
    public int TotalItems { get; set; }
}
```

Controller action example (Accounts, applied identically to every entity):

```csharp
[HttpGet("{id}")]
[ProducesResponseType(typeof(CrmApiResponse<AccountDto>), StatusCodes.Status200OK)]
[ProducesResponseType(StatusCodes.Status404NotFound)]
[ProducesResponseType(StatusCodes.Status401Unauthorized)]
public async Task<IActionResult> GetById(string id) { ... }

[HttpPost("page")]
[ProducesResponseType(typeof(CrmApiResponse<CrmApiPage<AccountDto>>), StatusCodes.Status200OK)]
public async Task<IActionResult> Page([FromBody] CommonGetPageReqDto request) { ... }
```

This also requires defining an actual **response DTO** per entity (`AccountDto`, `OpportunityDto`, ...) distinct from the Create/Update request DTOs — today there isn't one documented at all; the frontend infers response shape purely from what fields happen to come back at runtime. Response DTOs should include server-set fields the requests don't carry (`id`, `code`/number, `createdDate`, `lastModifiedDate`, computed totals) in addition to every request field.

---

## 4. Schema & namespace cleanup

Two independent issues found in the live spec's 73 schemas:

**4.1 Casing typos and namespace inconsistency.** Core entities live under proper-cased namespaces (`CRM.Account`, `CRM.Lead`, `CRM.Opportunity`, `CRM.Contact`, `CRM.Sector`, `CRM.Task`), but:

| Current | Should be | Issue |
|---|---|---|
| `App.Grpc.Protobuf.CRM.activityType.v1.DTO.CreateactivityTypeRequest` | `App.Grpc.Protobuf.CRM.ActivityType.v1.DTO.CreateActivityTypeRequest` | Both the namespace segment and the generated class name (`CreateactivityTypeRequest` — lowercase `a`) are mis-cased |
| `App.Grpc.Protobuf.CRM.leadstate.v1.DTO.CreateLeadStateRequest` | `App.Grpc.Protobuf.CRM.LeadState.v1.DTO.CreateLeadStateRequest` | Namespace segment lowercase; class name itself is fine |
| `App.Grpc.Protobuf.crm.dashboard.v1.DTO.*` | `App.Grpc.Protobuf.CRM.Dashboard.v1.DTO.*` | Entire module segment lowercase |
| `App.Grpc.Protobuf.crm.department.v1.DTO.*` | `App.Grpc.Protobuf.CRM.Department.v1.DTO.*` | Same |
| `App.Grpc.Protobuf.crm.meeting.v1.DTO.*` | `App.Grpc.Protobuf.CRM.Meeting.v1.DTO.*` | Same |
| `App.Grpc.Protobuf.crm.moduleparameters.v1.DTO.*` | `App.Grpc.Protobuf.CRM.ModuleParameter.v1.DTO.*` | Same, plus pluralization mismatch with its own controller route (`ModuleParameter`, singular) |
| `App.Grpc.Protobuf.crm.opportunitystate.v1.DTO.*` | `App.Grpc.Protobuf.CRM.OpportunityState.v1.DTO.*` | Same |
| `App.Grpc.Protobuf.crm.sendemail.v1.DTO.*` | `App.Grpc.Protobuf.CRM.SendEmail.v1.DTO.*` | Same, also plural-mismatch with controller route `SendEmailss` (double `s` — separately worth fixing) |
| `App.Grpc.Protobuf.crm.usermanagement.v1.DTO.*` | `App.Grpc.Protobuf.CRM.UserManagement.v1.DTO.*` | Same |

This points to these seven modules having been generated by different tooling/proto package conventions than the seven core entities — worth checking whether it's a `.proto` package-naming fix upstream (most likely and most correct) or something patchable only at the Swashbuckle layer.

**4.2 Swashbuckle schema-name churn.** Schema names carry auto-appended digits (`CreateAccountRequest5`, `CommonGetPageReqDto6`) that shift between backend restarts whenever Swashbuckle detects a duplicate short name and disambiguates by counter. This breaks any tooling that matches schemas by name across two pulls of the spec (already observed and worked around once — see `docs/` swagger-source notes: *"Swashbuckle renumbers duplicate schema names between backend restarts... compare field lists, not schema names"*).

**Action:** configure a stable schema ID strategy instead of relying on the default collision counter:

```csharp
services.AddSwaggerGen(options =>
{
    options.CustomSchemaIds(type => type.FullName!.Replace("+", "."));
});
```

Using the full namespace-qualified name (which, once §4.1 is fixed, is already unique) removes the need for Swashbuckle to append any disambiguating digit at all — the two fixes reinforce each other.

---

## Appendix: current live entity inventory (for reference)

The 26 entities confirmed present in the live spec today, none of which need new endpoints — only the §2–§4 hardening above:

`Accounts, AccountTypes, Activitys, ActivityEmployeeAttendees, ActivityPrioritys, ActivityStates, ActivityTypes, Contacts, Dashboard, Department, LeadSources, LeadStates, LeadTypes, Leads, Mails, Meetings, ModuleParameter, OpportunityStages, OpportunityState, OpportunityTypes, Opportunitys, Sectors, SendEmailss, TaskPrioritys, Tasks, UserManagement`
