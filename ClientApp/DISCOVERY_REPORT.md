# CRM Frontend — Discovery Audit Report

**Status:** Discovery only. No application source code was modified, refactored, deleted, or created during this audit.
**Scope:** Angular 18.2.14 CRM frontend (Module Federation remote `CRMRemote`), `snav-crm` / `startup-remote`.

---

## A. Project Overview

This is **`snav-crm`** (package.json name: `startup-remote`), an Angular 18.2.14 application built with `ngx-build-plus` + `@angular-architects/module-federation`, functioning as a **Module Federation remote** (`webpack.config.js` → `name: "CRMRemote"`, `filename: "CRMModule.js"`). No host application or `remoteEntry` reference exists anywhere in this repo — it cannot be evaluated as a standalone product; a host shell (external to this repo) is required to consume it.

Strong evidence this codebase is a **fork of a GNav HR product repurposed into a CRM**: `ApiBaseService` (`src/app/shared/api-base.service.ts:24`) hardcodes `protected module = 'GNavHR'`, every CRM API call is namespaced through it, and `app-routing.module.ts` carries ~50 lines of commented-out HR-domain routes (LeaveRequest, Resignation, Umrah, VehicleAllowance, etc.).

Build tool is **ngx-build-plus** (`ngx-build-plus:browser` / `:dev-server`), not the stock `@angular-devkit/build-angular` builder (`angular.json:18,71`), with custom `webpack.config.js` / `webpack.prod.config.js` layered on top. Routing is **hash-based** (`useHash: true`, `app-routing.module.ts:158`).

Confirmed stack: PrimeNG 17.18.15, Bootstrap 5.3.8, RxJS 7.8.2, Zone.js 0.14.10, ngx-translate 15, MSAL (`@azure/msal-angular` 5.3.1 / `@azure/msal-browser` 5.19.0), MS Graph client, ApexCharts 4.7.0 + ng-apexcharts 1.17.1, two local tarball libraries (`snav-library` = `gnav-plus-library@1.0.6`, `gnav-shared-lib@18.0.9`).

---

## B. Architecture Map

- **Bootstrap**: classic `NgModule` (`platformBrowserDynamic().bootstrapModule(AppModule)`), not standalone `bootstrapApplication`.
- **Standalone vs NgModule**: 31 of 70 components use `standalone: true` — a minority, adopted opportunistically rather than as a deliberate migration; the app is fundamentally NgModule/`loadChildren`-driven.
- **Core/shared/features**: `core/` holds interceptors and services; `shared/` holds `api-base.service.ts` (dead, see K), `shared.module.ts` (eagerly imports ~25 PrimeNG modules into `AppModule`), reusable components (`custom-grid` — 8 usages, `lookup-select` — 21 usages, both genuinely reused). `pages/CRM/` holds features. The split exists but is inconsistently followed.
- **State management**: no NgRx, no Angular Signals (`signal()`: 0 occurrences in CRM pages), only 2 files in the entire CRM area use `BehaviorSubject`. State is ad hoc — component-local fields plus direct service calls.
- **i18n**: standard `@ngx-translate` (`TranslateModule.forRoot`/`forChild` per feature module), English/Arabic only (`assets/i18n/en.json`, `ar.json`), loader factory sourced from `snav-library`.
- **Positive finding**: `tsconfig.json` has `strict: true`, `strictTemplates: true`, `strictInjectionParameters: true`, `noImplicitReturns` — strong compiler-enforced type safety exists despite the runtime issues documented below. Worth preserving and building modernization on top of.

---

## C. Module Federation Architecture

`webpack.config.js` exposes 15 modules. **11 of them — Contacts, Accounts, Opportunities, ProductLeads, PriceBooks, Calendar, Analytics, Campaigns, Marketing, Service, Knowledge — all resolve to the identical file**, `./src/app/pages/CRM/leads/leads.modules.ts`. **CONFIRMED**.

**Critical — 8 of those 11 exposed names have no matching export at all**, and will resolve to `undefined` for a host consuming them. Verified directly by reading `leads.modules.ts:80-87`:

```ts
export class LeadsModule { }

export { LeadsModule as AccountsModule };
export { LeadsModule as ContactsModule };
export { LeadsModule as OpportunitiesModule };
```

Only `AccountsModule`, `ContactsModule`, and `OpportunitiesModule` have explicit aliases. `CampaignsModule`, `MarketingModule`, `CalendarModule`, `AnalyticsModule`, `PriceBooksModule`, `ServiceModule`, `KnowledgeModule`, `ProductLeadsModule` are exposed in `webpack.config.js` but **do not exist as named exports** in the target file. A host doing the standard MF pattern `import('CRMRemote/CampaignsModule').then(m => m.CampaignsModule)` gets `undefined` back — this is not cosmetic aliasing, it is a broken federation contract for 8 of 11 names.

**Severity: Critical.** File: `webpack.config.js:36-58` vs. `leads.modules.ts:80-87`. Host/remote relationship and how the host is expected to consume these routes: **UNKNOWN** (no host repo present in this workspace).

Federation `shared` config (`webpack.config.js:106-123`) singleton-shares `@angular/core/common/router/forms/http`, `rxjs`, `gnav-shared-lib`, `@ngx-translate/core` — but **PrimeNG, primeicons, apexcharts, and ng-apexcharts sharing is commented out** (lines 114-116, 120-121). **Severity: Medium** — in a real federation scenario each remote can load its own copy of PrimeNG/ApexCharts, duplicating a large dependency across the host+remotes bundle.

### Fix options for the broken exposes map (not applied — decision needed)

**Option A — these 8 areas are genuinely meant to be one shared module (matches current apparent intent):**
1. Add the missing aliases in `leads.modules.ts` next to the existing 3.
2. Confirm with the host app owner that it calls `.then(m => m.<Name>)` per exposed name.
3. Rebuild the remote and smoke-test all 11 exposed names from a test host, confirming none resolve to `undefined`.
4. Document in `webpack.config.js` that these 11 names intentionally share one module, so a future contributor doesn't "fix" it into something that breaks `leads.modules.ts` routing.

**Option B — these are meant to become genuinely separate remotes eventually:**
1. Reduce `exposes` to only the names with real, distinct modules today: `CrmHomeModule`, `ActivitiesModule`, `LeadsModule`, `InboxModule`, `MeetingsModule`, `UsersModule`, `DepartmentModule`, `DashboardModule`.
2. Remove the other 8 broken entries until real per-domain modules exist.
3. Decide separately whether to build out the orphaned `pages/CRM/accounts/contacts/opportunities` folders (see K) into those real modules.
4. Coordinate with the host app once a decision is made — this is a breaking change for any host code already (incorrectly) expecting those 8 names to resolve.

---

## D. Dependency Issues

Verified directly against installed `node_modules/*/package.json` (declared range → resolved version → peer contract):

| Package | Declared | Resolved | Compatible w/ Angular 18.2 stack? | Evidence |
|---|---|---|---|---|
| `@angular/*` core/cdk/etc. | ^18.2.13/^18.2.14 | 18.2.14 | Yes | `npm ls` |
| `@angular/cli` | ^18.2.21 | 18.2.21 | Yes; `engines.node: "^18.19.1 \|\| ^20.11.1 \|\| >=22.0.0"` | `node_modules/@angular/cli/package.json:61` |
| `primeng` | ^17.18.13 | 17.18.15 | **Yes** | peerDeps: `@angular/core ^17.0.0 \|\| ^18.0.0`, `rxjs ^6.0.0 \|\| ^7.8.1` |
| `@azure/msal-angular` | ^5.2.4 | 5.3.1 | Yes | peerDeps: `@azure/msal-browser ^5.16.0` |
| `@azure/msal-browser` | ^5.10.1 | 5.19.0 | Yes, satisfies msal-angular's requirement | — |
| **`ng-apexcharts`** | ^1.12.0 | **1.17.1** | **No — Critical** | peerDeps: `@angular/core ^20.0.0`, `@angular/common ^20.0.0`, `apexcharts ^5.3.2` |
| `apexcharts` | ^4.0.0 | 4.7.0 | Violates ng-apexcharts' own peer requirement | ng-apexcharts wants `^5.3.2` |
| **`snav-library`** (`gnav-plus-library@1.0.6`, local tarball) | file: | 1.0.6 | **No — High** | peerDeps target `@angular/core ^16.2.0`, `@angular/cdk ^16.0.0`, `@angular/forms ^16.1.0`, `primeng ^16.7.1`, `quill ^1.3.7` (project runs quill 2.0.3), `@fortawesome/angular-fontawesome ^0.13.0` |
| `@fortawesome/angular-fontawesome` | required by snav-library | **not installed** | — | `npm ls @fortawesome/angular-fontawesome` → empty; confirmed unmet peer dependency |
| `gnav-shared-lib` (local tarball) | file: | 18.0.9 | **Yes** | peerDeps: `@angular/core ^18.2.6`, `@angular-architects/module-federation ^18.0.6` |
| `@angular-architects/module-federation` | ^18.0.6 | 18.0.6 | Yes | `peerDependencies: {}` (none declared) |
| TypeScript | ~5.4.5 | 5.4.5 | Yes | — |
| RxJS / Zone.js | ~7.8.0 / ~0.14.10 | 7.8.2 / 0.14.10 | Yes | — |

**Critical — `ng-apexcharts@1.17.1` requires Angular 20 and apexcharts ^5.3.2.** The project has Angular 18.2 and apexcharts 4.7.0 installed — a real, unresolved peer-dependency violation on the exact chart library the CRM's Analytics/Dashboard areas depend on. Any fresh `npm install` from this `package.json` is at real risk of resolving a broken chart library.

**High — `snav-library`'s peer contract targets Angular 16 / PrimeNG 16 / Quill 1.x**, while the host app runs Angular 18.2 / PrimeNG 17.18 / Quill 2.0.3, and its `@fortawesome/angular-fontawesome` peer isn't installed at all. It's imported directly into `AppModule` (`BreadcrumbModule`, `CardMenuModule`) and across ~36 files. `npm ls --depth=0` reports **no UNMET PEER DEPENDENCY errors** at the top level — npm's peer enforcement is looser for `file:` tarball deps, which is exactly why this is easy to miss without reading the tarball's own `package.json` directly.

**Node.js**: `@angular/cli@18.2.21`'s own `engines` field permits `>=22.0.0` with no upper bound, so Node 24.19.0 **does satisfy the literal semver range** — installs/builds will not hard-fail. However, Node 24 postdates Angular 18's actual tested/documented support matrix (which covered 18.19+/20.11+/22.x as of that release line). **Practical effect: likely works, but untested by the Angular team — a non-blocking but real risk, not a hard incompatibility. Severity: Medium (informational).**

**Medium — dependency hygiene**: `json-server` and `yarn` are listed under `dependencies` (not `devDependencies`) in `package.json:34,47` — dev/tooling packages ship as production dependencies.

---

## E. CRM Domain Map

Entities found, with confidence tags:

- **Lead** (CONFIRMED) — `src/app/pages/CRM/leads/leads.ts`: `{ id, description, arabicDescription, amount, currency, expectedCloseDate, note, account, status, type, leadSources, leadType, assignTo }`. Redundant `type` **and** `leadType` fields, and `leadSources` (plural) — naming inconsistency, resolution **UNKNOWN** without backend context.
- **Account** (CONFIRMED) — has `parentAccountId` (`account-detail.component.ts:293`, `crm-data.service.ts:65`) — hierarchical parent/child accounts.
- **Contact** (CONFIRMED) — `CrmContact` (`crm-data.service.ts:7-27`) includes `convertedFromLeadId`, confirming Contact-from-Lead lineage tracking.
- **Opportunity** (CONFIRMED, but duplicated) — `Opportunity`/`CrmOpportunity` interface is defined **twice**: once in the dead `pages/CRM/opportunities-list/` and again in the live `pages/CRM/leads/opportunities-list/`.
- **Campaign** (CONFIRMED) — has detail, hierarchy, attachments, and member sub-entities (`CrmCampaignNote`, `CrmCampaignAttachment`, `CrmCampaignMember`).
- **Quote, Case, Pricebook, PricebookEntry, Queue, Label** (CONFIRMED as modeled, UNKNOWN as functional) — full TypeScript interfaces exist in `crm-data.service.ts` (`CrmQuote`, `CrmCase`, `CrmPricebook`, `CrmPricebookEntry`, `CrmQueue`, `CrmLabel`), but **`crm-data.service.ts` (1,354 lines) contains zero `HttpClient` calls** — this entire rich data model is in-memory-only (`BehaviorSubject` arrays), never persisted to a real backend.
- **Product** — modeled via `CrmProduct` (re-exported from `CRM.service.ts`); functional depth **UNKNOWN**.
- **Meeting** (CONFIRMED) — `view-edit-meetings.component.ts:52,114,177` has a **required `contactId` field** — Meetings link to Contacts by ID. No `leadId`/`accountId`/`opportunityId` field exists in this component — **CONFIRMED absence** of a direct Meeting↔Lead/Account/Opportunity link.
- **Task** (CONFIRMED) — there is **no standalone Task entity**. `'task'` is one value of a `type` union (alongside `'call'`, `'email'`, `'meeting'`) inside the `Activity` interface embedded in `lead-detail.component.ts`, `account-detail.component.ts`, `contact-detail.component.ts`, `opportunity-detail.component.ts` — Tasks are a sub-type of Activity, not a first-class entity.
- **User / Permission** — `CRM_PERMISSIONS` is a large, well-structured permission-key catalog (`permission.service.ts`), but enforcement is UI-hiding only (see I).
- **Calendar events** — `calendar.component.ts:40,44` shows a polymorphic-association pattern: `relatedTo: 'yy-', relatedType: 'opportunity'`. This looks like a generic "linked to any entity type" design, but the entire array is hardcoded mock literals — whether it reflects a real backend schema is **UNKNOWN**.

---

## F. Entity Relationships

```
Lead ──(convert)──> Account (new or existing)
Lead ──(convert)──> Contact (new or existing, convertedFromLeadId ← Lead.id)
Lead ──(convert, optional)──> Opportunity (new or existing)
Account ──(1:N, self-referential)──> Account (parentAccountId)
Account/Contact/Opportunity/Case ──(name-string match, NOT a real FK)──> Account
Opportunity ──(1:N)──> OpportunityLineItem, OpportunityContactRole (contactId — real FK here)
Campaign ──(1:N)──> CrmCampaignMember, CrmCampaignNote, CrmCampaignAttachment
Meeting ──(contactId, required)──> Contact
Task ──(sub-type of Activity.type)──> embedded in Lead/Account/Contact/Opportunity detail views
Quote ──(opportunityId field)──> Opportunity   [interface-level only, INFERRED functional]
```

**New/refined finding — Account↔Contact/Opportunity/Case linkage is by name string, not ID (CONFIRMED)**:
```ts
// account-detail.component.ts:226,231,236
this.relatedCases = list.filter(cs => (cs.accountName||'').toLowerCase().trim() === accName);
this.relatedOpportunities = list.filter(o => (o.accountName||'').toLowerCase().trim() === accName);
this.relatedContacts = list.filter(c => (c.accountName||'').toLowerCase().trim() === accName);
// contact-detail.component.ts:283,288,296 — identical pattern, keyed off contactData.accountName
```
`CrmOpportunity`, `CrmContact`, and `CrmCase` all carry `accountName: string` (not `accountId: string`) as their link back to an Account. Both detail screens resolve "related records" by lower-cased, trimmed string equality on that name. **This is a real data-integrity weakness**: two accounts with identical names collide; renaming an account silently orphans every record that pointed at the old name. Confirmed as a systemic pattern (identical in both files), not a one-off. **Severity: Medium.**

**Two Lead shapes disagree (CONFIRMED)**: the typed `leads/leads.ts` interface (used by `LeadsService`'s real HTTP calls) vs. `crm-data.service.ts:987`'s own untyped `private _leads: any[]` mock store, which writes fields (e.g. `isConverted: boolean`) that don't exist in `leads.ts` at all.

**A dead bridge method (CONFIRMED)**: `crm-data.service.ts:1238` defines `applyConversion(_apiResponse: any, leadData, owner, leadId, createOpp)`, whose signature (an unused `_apiResponse: any` first parameter) strongly suggests it was meant to reconcile the **real** backend's `ConvLeadToOpport` response into the mock store. Zero live call sites exist (only one commented-out call at line 1353). **INFERRED**: intended integration point between the real API and the mock store, abandoned mid-build.

---

## G. CRM Business Workflows — Lead Lifecycle

The actual lead lifecycle, reconstructed from code — **not** the assumed `Lead → Contacted → Qualified → Converted → Opportunity → Lost` flow, which does not exist as such:

- **Lead states actually defined** (`LeadsService.getState()`, `leads.service.ts:90-92`): `Unqualified`, `Qualified`, `Contracted`, `Open`. **CONFIRMED**, but inconsistent with `lead-detail.component.ts`'s `isConverted()`/`isUnqualified()` (lines 512-513), which only test for `'Qualified'` / `'Unqualified'` — a simplified two-state view layered on top of the four-value service list. "Contracted" is plausibly a typo for "Contacted" — **INFERRED**, unverified.
- **Lead type**: Government / Private / Both (`leads.service.ts:81`). **Lead source**: 11 fixed values (Advertisement, Employee Referral, External Referral, Partner, Public Relations, Seminar–Internal/Partner, Trade Show, Web, Word of Mouth, Other). Both **CONFIRMED**, both hardcoded client-side constants (`of([...])`), not fetched from any backend lookup endpoint.
- **Backend conversion APIs exist** (CONFIRMED, `leads.service.ts`): `changeState(item)` → `POST .../Leads/ChangeLeadState`; `convert(item)` / `moveDataLeads(item)` → `POST .../Leads/ConvLeadToOpport`.

### There are three separate, inconsistent implementations of "convert lead," and only the least functional one is reliably reachable:

1. **`LeadConvertComponent`** (`leads/lead-convert/lead-convert.component.ts`), routed at `leads/convert/:id` (`leads.routing.ts:129`) — **CONFIRMED non-functional stub**: `leadName = 'Mr. Mohammad Ali'`, `accountName = 'Gulf Metal'` are hardcoded literals; `onConvert()` does `console.log('Processing Conversion...')` then navigates away — **no data is read or saved**. **Severity: Critical.**
2. **`ConvertToOpportunityComponent`** (`leads/convert-to-opportunity/`) — the only implementation that calls the **real backend**: a proper `FormGroup` with `Validators`, calling `LeadsService.convert()` → `POST .../Leads/ConvLeadToOpport`. But it is **orphaned dead code**: `leads.component.ts:46` declares `@ViewChild('convertDialog') convertDialog!: ConvertToOpportunityComponent`, yet `leads.component.html` contains **no `#convertDialog` template reference anywhere** — confirmed via direct grep, zero matches. The ViewChild can never resolve; this component is never instantiated in the running app. **Severity: Critical.**
3. **`CrmDataService.convertLead()`** (`crm-data.service.ts:1112-1236`) — the implementation that is **actually reachable**, called from both `lead-list.component.ts:728` and `lead-detail.component.ts:428`. Genuinely well-built: supports new-or-existing Account, new-or-existing Contact, optional new-or-existing Opportunity, sets `status: 'Qualified'` post-conversion, has validation (`getConvertValidationError()`) and error handling. **But it is entirely in-memory** — `crm-data.service.ts` has zero `HttpClient` usage, so nothing here persists past a page reload.

**Net conclusion (CONFIRMED)**: running "convert lead" from the UI a user can actually reach does not call the backend at all — it only updates client-side mock state. The one code path that does call the real conversion API is unreachable dead code. **This is the single most important finding regarding this app's Lead lifecycle.**

**Also confirmed**: `LeadsListComponent` (real, data-bound) vs. `LeadsTableComponent` (134 lines, confirmed 100% static mock arrays, zero service/HTTP calls) are both live routes for listing leads — a second duplicate-implementation pair.

---

## H. Confirmed Business Rules

- Lead conversion can optionally create/link Account, Contact, and Opportunity independently (new-or-existing per entity) — `ConvertLeadParams` shape, `crm-data.service.ts:28-42`.
- Accounts support parent/child hierarchy — `account-detail.component.ts:293`.
- Contacts, Accounts, and Opportunities track lead provenance via `convertedFromLeadId`.
- Lead type is restricted to Government/Private/Both; lead source to 11 fixed values.
- Meetings require a linked Contact via `contactId`.
- Tasks are a sub-type of Activity, not a standalone entity.
- The only *reachable* "convert lead" UI does **not** persist to the backend (see G).

## I. Inferred Business Rules

- Quotes relate to Opportunities (field-naming inference from `CrmQuote.opportunityId` only, not confirmed via a service method).
- "Contracted" lead state is likely a typo for "Contacted."
- `applyConversion()` was intended to bridge the real backend's conversion response into the mock store (unused, dead code).
- The calendar's `relatedTo`/`relatedType` polymorphic pattern reflects a real backend schema (only seen in hardcoded mock data).
- Backend independently re-validates the `CRM.*` permission keys per request — **cannot be confirmed from this repo; explicitly out of scope.**

## J. Unknown Business Rules

- Whether Product/Pricebook/Quote/Case/Queue have any real backend counterpart at all, or are purely aspirational interfaces never wired up.
- Whether `leadSources` vs `leadType`/`type` field duplication in the `leads` model reflects distinct backend concepts or is simply redundant.
- Whether the real backend Lead DTO shape matches what the mock conversion path assumes (`company`, `firstName`, `lastName` fields) — the typed `leads.ts` interface has none of these, so this is doubtful but unconfirmed.
- What the real backend `ConvLeadToOpport` endpoint actually does (creates what, links how, updates the source Lead's status how).
- Whether Module Federation's 8 broken exposes (section C) fail loudly or silently on the host side — the host app isn't in this repo.

---

## K. Angular Architecture Issues

| # | Severity | File | Evidence | Why it matters | Recommended approach |
|---|---|---|---|---|---|
| 1 | **Critical** | `src/app/core/AuthInterceptor.ts:7` | Full JWT bearer token hardcoded as a class field, attached to every non-Graph request; imported/registered in `app.module.ts:69,128-131` | Committed credential, permanently in git history, reveals internal infra (Keycloak realm, an HR-admin-role email) | Remove immediately (fix plan in section M below); rotate credentials; scrub git history |
| 2 | **Critical** | `app.module.ts` + `core/service/service.module.ts:22` | Two classes both named `AuthInterceptor` registered simultaneously: `core/AuthInterceptor.ts` (hardcoded token, via `AppModule` providers `app.module.ts:128-131`) and `core/interceptor/auth.interceptor.ts` (legitimate, reads `AuthService.accessToken`, via `ServiceModule` which `AppModule` imports at line 106); `MsalInterceptor` also registered (`app.module.ts:133-134`) | 5 interceptors run on every request; which token actually reaches the backend is not determinable from code — real correctness + security bug | Delete the legacy `core/AuthInterceptor.ts`; keep only the dynamic one |
| 3 | **Critical** | `webpack.config.js:36-58` vs `leads.modules.ts:80-87` | 8 of 11 MF-exposed names have no matching export | Host federation contract broken for those 8 names | See section C fix options |
| 4 | **High** | `shared/api-base.service.ts` | Well-built generic HTTP wrapper; `grep -rl "extends ApiBaseService" src/app` → 0 hits | Dead abstraction; every feature service hand-rolls its own HTTP/error handling | Either adopt it consistently or delete it |
| 5 | **High** | `pages/CRM/accounts/`, `contacts/`, `opportunities/`, `opportunities-list/` | Full standalone component/service/module/routing folders (~2,712 LOC) referenced by no route and no MF expose | Genuine dead code; risk of editing the wrong copy | Delete after confirming with the team, or document as intentionally deprecated |
| 6 | **High** | ~52 `.component.ts` files under `pages/CRM` | Only 1/52 uses `ChangeDetectionStrategy.OnPush`; 0 uses of `signal(`/`computed(`/`effect(` anywhere in `src/app` | Angular 18 app with zero adoption of Signals or OnPush | Roll out OnPush + Signals incrementally, starting with the largest grid components |
| 7 | **High** | e.g. `users/view-edit-user/view-edit-user.component.ts:143-151`, duplicated in `department/view-edit-department/view-edit-department.component.ts:141-151` | Nested `.subscribe()` inside `.subscribe()`, no teardown; a stray `debugger` statement at `view-edit-user.component.ts:142` | Classic RxJS anti-pattern + potential leak on repeated navigation; `debugger` ships to prod bundle | Refactor to `switchMap`, add `takeUntil`/`Subscription` teardown, remove `debugger` |
| 8 | **Medium** | `leads-list/lead-list.component.ts` (1772 lines), `contact-list.component.ts` (1306), `account-list.component.ts` (1019), `opportunity-detail.component.ts` (998), `knowlegde.component.ts` (990), `lead-detail.component.ts` (944), `crm-data.service.ts` (1354) | Line counts via `wc -l` | "God component/service" risk — hard to test/maintain | Extract sub-components, move logic to services |
| 9 | **Medium** | `src/app/shared/shared.module.ts:5-38` | ~25 PrimeNG modules imported eagerly, `SharedModule` imported directly (not lazily) into `AppModule` (`app.module.ts:108`) | All PrimeNG surface area loads in the initial bundle regardless of visited route | Split `SharedModule` per feature or make heavy pieces lazily importable |
| 10 | **Medium** | `leads.routing.ts:108` vs `:147` | Same components registered twice — as children of the leads root path and again as top-level sibling routes (e.g. `accounts` at both locations, same `AccountsListComponent`) | Route-table confusion, dead-code smell, mirrors the pattern in `app-routing.module.ts` | Consolidate to one routing definition per component |
| 11 | **Low** | Interceptors + `add-leads.component.ts:99` | `console.log` in `auth.interceptor.ts:24`, `error-handler.interceptor.ts:16`, `LoadingInterceptor.ts:14`; ~40 more across `pages/CRM`; `debugger` in `add-leads.component.ts:99` | Debug noise ships to prod, minor perf/security hygiene | Strip before release, add a lint rule (`no-console`, `no-debugger`) |

---

## L. Performance Issues

| Severity | Issue | Evidence | Why it matters |
|---|---|---|---|
| High | 175 `*ngFor` occurrences, only ~8 use `trackBy` (~4.5%); **0** usage of the new `@for`/`track` syntax anywhere | grep across `pages/CRM/**/*.html` | Missing `trackBy` forces full DOM re-creation on every refresh of leads/contacts/accounts/opportunities grids |
| High | 152 `.subscribe(` calls across `pages/CRM`, only 11 components implement `ngOnDestroy`; `takeUntil`/`takeUntilDestroyed` used **zero** times; async pipe essentially unused | direct grep | Systemic subscription-leak risk, not isolated |
| High | Default (non-OnPush) change detection on 51/52 components, several 1000+ lines, bound to large PrimeNG tables | see K-6 | Unnecessary CD cycles across large grids |
| Medium | `SharedModule` eager PrimeNG imports (K-9) | `shared.module.ts` | Bloats initial bundle for every route |
| Medium | Module Federation `shared` config omits PrimeNG/apexcharts sharing | `webpack.config.js:114-121` (commented out) | Possible duplicate PrimeNG/ApexCharts payload across host+remote at runtime |
| Medium | Production budgets set to `maximumWarning: 50mb` / `maximumError: 100mb` | `angular.json:44-49` | 10-50x a typical target; CI will essentially never warn about bundle bloat |
| Medium | Lazy-loading defeated — 11 "areas" redirect into the single 28.7k-line `leads` chunk | `app-routing.module.ts:142-152`, `leads/` = 28,758 LOC / 121 files | Visiting any one of Accounts/Contacts/Opportunities/Campaigns/Calendar/Analytics/etc. forces downloading and parsing the entire module |
| Low | `LoadingInterceptor.ts:17-19,25-27` wraps loading-flag updates in `setTimeout()` | direct read | Minor unnecessary async indirection on every HTTP call |

---

## M. Security & Permission Issues

| Severity | Issue | Evidence | Frontend-only or real exposure? |
|---|---|---|---|
| **Critical** | Hardcoded, live-looking JWT committed to source, attached to every request | `core/AuthInterceptor.ts:7`, registered `app.module.ts:69,128-131` | **Real credential exposure** — reveals Keycloak realm ID, an internal email/role claim; permanent in git history regardless of current token validity |
| **Critical** | A second hardcoded JWT is dead-commented in `permission.service.ts:39` | direct read | Still a leaked credential in version-control history even though inactive |
| **High** | Duplicate/conflicting `AuthInterceptor`s + `MsalInterceptor` all registered together | K-2 above | Correctness bug with security consequence — can't verify which token backend actually receives |
| **High** | Zero route guards anywhere — `grep -r "CanActivate\|canActivate\|Guard" src/app` → no results | direct grep | Combined with a leaked bearer token baked into the JS bundle, there is no client-side gate backing anything up either |
| Medium | `accessToken` stored in plaintext `localStorage` (`core/service/auth.service.ts:32,39`); **not cleared on 401/403** — `error-handler.interceptor.ts:24` only clears `sessionStorage` | direct read | Session-invalidation gap: a 401 doesn't actually log the user out of their own token store |
| Medium | Permission enforcement is presentation-layer only | `permission.directive.ts:34` calls `GNavAuthService.IsGranted()` and conditionally renders/removes template content — does not block navigation or API calls | Whether the backend independently re-checks the same `CRM.*` permission keys is **UNKNOWN/out of scope** for this frontend repo. If it does not, the directive is the only gate that exists |
| Low | MSAL config is placeholder-only: `clientId: 'YOUR_CLIENT_ID'`, `authority: '.../YOUR_TENANT_ID'` (`app.module.ts:75-76`) | direct read | No secret leaked, but confirms MSAL/Graph login isn't actually wired for real use |
| Low | Token claims logged via `console.log`/`debugger` in interceptors and `permission.service.ts:26-28` | direct read | Leaks role/claims to browser console in production |

### Step-by-step fix proposal — Critical Issue #1 (hardcoded token & duplicate interceptor) — NOT APPLIED

1. Rotate the leaked credential first, outside the codebase (infra/ops action, not a code change).
2. Delete `src/app/core/AuthInterceptor.ts` entirely — fully superseded by `core/interceptor/auth.interceptor.ts`.
3. Remove its registration in `app.module.ts`: the import at line 69 and the provider block at lines 128-131. Leave the `MsalInterceptor` provider (lines 133-134) intact.
4. Verify no other file imports from `./core/AuthInterceptor` before deleting.
5. Confirm `ServiceModule`'s `AuthInterceptor` is sufficient on its own by tracing `AuthService.accessToken` end-to-end.
6. Align `error-handler.interceptor.ts:24` to also clear the `localStorage` `accessToken` on 401/403, not just `sessionStorage`.
7. Rename one of the two `AuthInterceptor` classes to prevent this exact confusion recurring.
8. Remove the dead-commented leaked token in `permission.service.ts:39`.
9. Test: confirm outgoing `Authorization` headers carry the real session token, confirm a simulated 401 clears storage and redirects to login, confirm MS Graph calls still work via `MsalInterceptor`.

---

## N. UX & Accessibility Issues

| Severity | Issue | Evidence |
|---|---|---|
| High | `htmlFor` (invalid in Angular templates — should be `for`) used **75 times across 12 CRM templates** | e.g. `add-leads.component.html:9` |
| High | `lead-detail.component.html` has 69 `<label>` tags, `account-detail.component.html` has 50 — **0** use a real `for=` association | direct grep |
| Medium | Accessibility signal very low overall — only 9 total `aria-*` attributes across 23 templates in `pages/CRM/leads/`, concentrated in one file | direct grep |
| Medium | No loading-state pattern found — `ngx-spinner` unused anywhere in `pages/CRM` despite being a dependency | grep, 0 hits |
| Medium | No empty-state messaging on most PrimeNG tables sampled (e.g. `leads-table.component.html:40` has no `emptymessage`) | direct read |
| Medium | Error-state handling inconsistent — most detail/edit screens wire `<p-toast>` to `messageService`, but `leads-table.component.html` (mock-data-only) has neither | cross-referenced with G |
| Low | Primary "add lead" dialog (`leads-table.component.html:111-166`) uses plain `[(ngModel)]` with no validators/error messages, unlike the separate reactive-forms status-update dialog which does show inline errors | direct read |

---

## O. Testing Gaps

| Severity | Issue | Evidence |
|---|---|---|
| **Critical** | Zero service-layer tests anywhere — no `*.service.spec.ts` for `leads.service.ts`, `crm-data.service.ts`, `CRM.service.ts`, or any of ~15 CRM services; `grep -rl "HttpTestingController"` → 0 hits repo-wide | direct grep |
| High | Every sampled `.spec.ts` (10+ across leads/accounts/opportunities/users/permission/meetings) is unmodified Angular CLI boilerplate (`expect(component).toBeTruthy()` only); `meetings.component.spec.ts` is entirely commented out | direct read |
| High | No e2e testing at all — no Cypress/Playwright/Protractor config, no `e2e` architect target in `angular.json` | direct check |
| High | Business logic entirely untested: `LeadsService.LoadDate()` date transform, `ConvertToOpportunityComponent.onSave()` conversion payload + regex validators, and the fact `LeadConvertComponent` is a non-functional stub — none of this is caught by any spec | cross-referenced |
| Medium | `permission.directive.spec.ts` instantiates `new PermissionDirective()` with zero arguments against a 4-dependency constructor — effectively a vacuous test | direct read |

---

## P. Code Duplication

- **Two Lead→Opportunity conversion UIs** — only `ConvertToOpportunityComponent` is real (and unreachable); `LeadConvertComponent` is a dead stub, both live in routing.
- **Two Lead list UIs** — `LeadsListComponent` (real) vs `LeadsTableComponent` (100% mock data), both routed.
- **Two `AuthInterceptor` classes**, both registered (K-2/M).
- **Orphaned duplicate folders**: `pages/CRM/accounts/`, `contacts/`, `opportunities/`, `opportunities-list/` — never referenced by routing or Module Federation `exposes`; even the `Opportunity` model interface is duplicated at both locations.
- **Nested-subscribe anti-pattern duplicated verbatim** between `users/view-edit-user` and `department/view-edit-department`.
- **Duplicate routing entries** — same components registered as both children and top-level siblings in `leads.routing.ts`.
- **8 Module Federation exposed names alias to a file with no matching export** (functionally, a duplication/mismapping issue as much as a bug).

---

## Q. Scalability/Maintainability Issues

- The **entire CRM domain is structurally consolidated into one Angular module named "leads"** (28,758 lines / 121 files) — Accounts, Contacts, Opportunities, Campaigns, Marketing, Calendar, Analytics, Service, Knowledge, Price Books, Product Leads are all sub-routes of it. This blocks independent ownership, versioning, or federation of these areas despite the Module Federation architecture nominally supporting that.
- `snav-library` is frozen at Angular-16/PrimeNG-16/Quill-1 peer expectations while the host app is on Angular 18/PrimeNG 17/Quill 2 — blocks any future clean PrimeNG upgrade until the library itself is republished against current peers.
- Dropdown option lists (lead source/type/state) are hardcoded in the service layer rather than driven by a config API — any business change requires a frontend redeploy.
- Two named-identical `AuthInterceptor` classes in different folders is a strong signal of an **incomplete, mid-flight migration** left in the codebase, not a one-off mistake — worth understanding intent before further auth work.
- `json-server`/`yarn` shipped as production dependencies is a minor but real packaging-hygiene debt.

---

## R. Recommended Review Order

1. **Security first**: remove `core/AuthInterceptor.ts` (hardcoded token), resolve the duplicate-interceptor registration, rotate credentials (fix plan in section M).
2. **Broken Module Federation exposes map** — decide Option A vs. B (section C) with the host-app owner before touching `webpack.config.js`.
3. **Lead conversion path** — decide whether `ConvertToOpportunityComponent` (real API, dead) or `CrmDataService.convertLead()` (reachable, mock-only) is the intended implementation; retire the losing alternative and the `LeadConvertComponent` stub.
4. **Session-invalidation gap** — `accessToken` (localStorage) not cleared on 401/403.
5. **Dead duplicate module trees** (`accounts/`, `contacts/`, `opportunities/`) — confirm with the team whether abandoned or mid-migration before deleting.
6. **`snav-library`/`ng-apexcharts`/`apexcharts` peer-dependency conflicts** — confirm what's actually resolving in the lockfile before any further dependency work; these are silent breakage risks.
7. **Backend permission enforcement** — confirm (not derivable from this repo) whether the `CRM.*` permission keys are independently checked server-side; this determines whether the frontend-only enforcement in section M is a critical gap or a non-issue.
8. **RxJS unsubscribe hygiene and OnPush/Signals adoption** — systemic, worth a dedicated pass given the 152-subscribe / 11-ngOnDestroy ratio.
9. **Test coverage for business logic**, starting with whichever lead-conversion path is chosen in step 3.
10. **UX/accessibility**: fix `htmlFor`→`for`, add `aria-label`s, add loading/empty states.

---

*Report compiled from direct source inspection across the full CRM module tree, `node_modules` dependency verification, and targeted deep-dives into the Lead/Account/Contact/Meeting/Task DTO linkage. No files outside this report were created or modified.*
