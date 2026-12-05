# CLAUDE.md

## Goal

Standalone CRM (SNav CRM): its own infrastructure, no client data, no secrets.

## Handover: UI audit "zero dead UI" (state on 2026-12-01)

Read this first if you are picking the work up. Goal: every visible page, tab, modal, dropdown and button works end
to end over REST with SQL Server persistence (no mock data, no dead links, no ERP/HR leftovers).

**Repo and git**
- Repo `D:\my work\MyCRM`, branch `main`, no remote push ever (do not push). Never touch `D:\my work\-CRM` (the
  reference frontend) or `D:\my work\CRM` (the old GNav repo).
- Commits: phase 1 `2d22252` (remove ERP/HR/Marketing UI, standard REST routes, account currency); phase 2 `b35cde2`
  (record panels, users directory, campaigns, SetActive, Convert Lead over REST); phase 3 `16d457e` (sales over REST:
  products, price books, catalogs, deal products, quotes + SyncQuote, orders, invoices, payments, contracts; Product
  Code per workspace; `tools/ui-audit/`); phase 4 `a057399` (service over REST: cases, knowledge, escalations, queues,
  assignment rules); Case ↔ Queue `79bc071` (cases in queues); phase 5 `024cfe5` (final crawl, 9 missing run-time
  routes, list-page fixes, descending sort); theme `bff9b66` ("Royal Emerald & Gold" tokens, typography, ground)
  and `11cbecd` (module tab tints); then the omnichannel E-Commerce pass (Facebook Messenger, Case/Order links,
  create case/contact, `tools/omnichannel/`; see "Omnichannel E-Commerce pass") `21c1373`. Uncommitted, awaiting
  approval: real-channel setup (IMAP inbound, Live setup, `configure-real-channels.ps1`; see "Real channels in local dev"),
  and No-Code list views batch 1 (saved columns/sort, per-user pinned default, column picker on the 5 list pages; see
  "No-Code list views, batch 1").
- Workflow per phase: implement → `npm run build` + Karma + `dotnet test CRM.sln` → live E2E on 5041 (0 failing
  calls) → update this file → report to the user and ASK before committing. Commit messages end with
  `Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>`. PowerShell 5.1 shell: write commit messages to a
  file and `git commit -F <file>`; no `&&`. Never commit secrets, `settings.local.json`, or the dev password.

**Environment**
- DB: LocalDB `(localdb)\mssqllocaldb`, database `MyCrmDev` (RCSI on; AUTO_CLOSE turned OFF on 2026-12-01 to stop
  ~30 s stalls). Integration tests use their own `MyCrmTest` (AUTO_CLOSE also OFF since 2026-12-01: with it on, tests
  failed with SQL connection timeouts). If tests time out on SQL, check `is_auto_close_on` in `sys.databases` first.
- API: `$env:DevAuth__AutoSignInUser="manager"; dotnet run --project Services/CRM --launch-profile http` →
  http://localhost:5041 (Swagger at `/swagger`). Stop it before `dotnet test` (it locks `CRM.exe`).
- Client: `cd ClientApp; npm start` → http://localhost:4236. No login page: it relies on dev auto sign-in.
- Dev tenant `4b129e86-895f-4a62-ab0f-ce14bcdc6cbc`; routes are `api/{tenant}/CRM/...`. Dev users (ids
  `0d5e7a01-0000-4000-8000-00000000000N`): 1 manager, 2 rep, 4 admin (`admin@example.com`, CRM.Admin); `portal` exists
  for the portal. Tokens: `POST /api/dev/token { "user": "manager" }`.
- Tests: `cd ClientApp; npm run build`; Karma `npx ng test --watch=false --browsers=ChromeHeadless` with
  `CHROME_BIN` = Edge (`C:\Program Files (x86)\Microsoft\Edge\Application\msedge.exe`), 1924 specs at phase 2;
  `dotnet test CRM.sln` (400 tests at phase 2; `CustomFieldValueTests` can time out under load, passes alone).
  Karma prints ~140 NG0205 console lines; they predate the audit.
- Verification scripts in `tools/ui-audit/` (need the API on 5041 as manager and, for `ui-*`/`audit-all`, the
  client on 4236; Node 22 + Edge, no npm packages):
  - `live-p1.ps1` (38 checks), `live-p2.ps1` (47), `live-p3.ps1` (38, the sales chain), `live-p4.ps1` (20, the service
    chain): REST E2E create/read/update/link/delete + DB checks, clean up after.
  - `ui-p2.js` (19: Lead page Log Call assignee, Notes, Files, Campaigns), `ui-convert.js` (14: Convert Lead →
    Account + Contact + Opportunity + contact role + DB), `ui-case-queue.js` (14: Case ↔ Queue in the real UI),
    `ui-peek.js <path> [button]` (what a page shows).
  - `audit-all.js <label>`: every page/tab/New dialog, records failing calls (`AUDIT_PAGES` filters; record ids from
    `audit-ids.json` or the file in `AUDIT_IDS`: opp, acc, con, lead, case). The ids in `audit-ids.json` are seeded
    records without an owner, so their account/contact pages show a custom-fields 404 and "not visible" banners (by
    the user's decision); for a clean crawl create owned records through the API, point `AUDIT_IDS` at them, delete
    them after.
  - `scan-calls.js <ClientApp/src/app> <routes.txt> <out.json>`: every client call site vs the API routes. Routes
    file = `METHOD /path` lines from `/swagger/v1/swagger.json`.
  - `contract-gaps.js <repo>`: POST/PUT bodies that lack a field the backend requires (see contract below).
  - `blockers.ps1`: logs SQL blocking on MyCrmDev.

**Conventions established in phases 1-2 (follow them)**
- REST controllers over the existing MediatR handlers, one per module: `<Module>/<Module>RestEndpoints.cs`,
  `[Route("api/{__tenant__}/CRM/<Entities>/v1")]`, base `Shared/RestControllerBase` (`Send(cmd, ct, shape?)` runs the
  command's validator first → 400 `ValidationProblemDetails`; `Invalid(field, msg)`; `IdOrNull(string)`; bodies
  `RestPageBody { grpcReq }` for `/page`, `RestIdBody`, `RestIdsBody`). Route shape the client expects: `POST` create,
  `PUT` update (id in body), `DELETE {id}`, `GET {id}`, `POST page`, `POST GetAll` + `POST all`, extra actions as
  `POST <Action>`. Examples: `Campaign/CampaignRestEndpoints.cs`, `Note/NoteRestEndpoints.cs`,
  `OpportunityContactRole/OpportunityContactRoleRestEndpoints.cs`. Older endpoints got extra
  `[HttpPost("~/api/{__tenant__}/CRM/...")]` routes instead (phase 1).
- Errors (Program.cs): not found 404, forbidden 403, conflict 409, domain/validation 400; a delete blocked by a
  foreign key → 409 `RecordHasRelatedRecords` with `Program.StillLinkedMessage` ("it still has related … records").
  The user wants that 409 kept (no cascade) e.g. for a lead with calls/emails.
- `""` for a `Guid?` in any JSON body is null (`Shared/EmptyStringAsNullGuidConverter`); the screens send "" for
  missing ids.
- Client request contract: `crm-api.contract.generated.ts` (never edit by hand) strips fields the old gateway did not
  declare. Add MyCRM's own fields to `MYCRM_REQUEST_FIELDS` in `crm-api.contract.ts`, keyed `'POST Contacts'`,
  `'PUT Opportunitys'` (entity names as the client spells them), then run `contract-gaps.js`.
- Opportunity name travels as `description` from the screens (`OpportunityName.Of` server side); contacts send
  `firstName`/`lastName` (+ `fullName`, split by `ContactNames.Resolve` when the names are blank).
- Users directory: `POST Users/v1/all` (`Auth/UserDirectoryEndpoint`), used by every owner/assignee picker
  (`CrmUsersService`, lookup-select `entity="Users"`). `Accounts|Contacts/v1/SetActive`.
- Dev auto sign-in has no client token: the current user comes from `/api/auth/me` (`rememberSignedInUser`).
- `shared/missing-endpoint.ts`: panels answer empty for a framework 404/405 (`isUnavailableEndpoint`). So a missing
  route looks like an empty panel, not an error: always verify with `scan-calls.js` and the network log.
- Tests per phase: `Tests/CRM.IntegrationTests/StandardRoutesPhase{1,2}Tests.cs`, `LeadConversionContactTests.cs`.

**Remaining scope** (the Convert Lead FirstName/LastName bug is fixed and committed in phase 2). `scan-calls.js` on
2026-12-01, before phase 3: 85 client call sites had no route; after phase 3: 26, all phase 4 (Cases, CaseArticles,
CaseEscalations, KnowledgeArticles, Queues, QueueMembers, AssignmentRules) plus `Currencies/v1` POST at
leads.service.ts:434, a scanner false positive (the call is `Currencies/v1/all`, which exists). The handlers all exist
(gRPC only); each needs a REST controller, then UI E2E.
- Phase 3, sales (DONE, uncommitted; list kept for reference):
  - `Products/v1`: POST, PUT (body; `CRM.service.ts` also PUT `{id}`), GET `{id}`, DELETE `{id}`, page.
    Product Code unique per workspace (`TenantId, ProductCode` index), duplicate → 409.
  - `PriceBooks/v1`: POST, PUT, GET `{id}`, DELETE `{id}`. `PricebookEntries/v1`: POST, PUT, GET `{id}`,
    DELETE `{id}`, page, all.
  - `Catalogs/v1` and `Categories/v1`: POST, PUT, GET `{id}`, DELETE `{id}`. `ProductCategories/v1`: POST,
    page, DELETE `{id}`.
  - `OpportunityProducts/v1`: POST, PUT, DELETE `{id}`, GetAll|all, page. Deal amount from its line items.
  - `Quotes/v1`: POST, PUT, DELETE `{id}`, GetAll|all, page, `SyncQuote` (quote lines ⇄ deal products).
    `QuoteLineItems/v1`: POST, PUT, DELETE `{id}`, GetAll|all.
  - `Orders/v1`: POST, PUT, DELETE `{id}`, page. `OrderLineItems/v1`: POST, PUT, DELETE `{id}`, GetAll|all.
  - `Invoices/v1`: GET `{id}`, GetAll|all, page, `GenerateInvoice`. `Payments/v1/RecordPayment`.
  - `Contracts/v1`: POST, PUT, DELETE `{id}`, GetAll|all, page.
  - `Currencies/v1` POST (leads.service.ts:434).
  - `GET Accounts/v1/` (CRM.service.ts:26, method mismatch) and `CRM.service.ts` Products calls: check whether
    they are still used, else delete.
  - Live chain to prove: product → price book entry → deal product → quote + lines → SyncQuote → order → invoice →
    payment, reload, DB.
- Phase 4, service (DONE, uncommitted; list kept for reference):
  - `Cases/v1`: POST, PUT, GET `{id}`, DELETE `{id}`, page. Linked to contact, account and queue.
  - `CaseArticles/v1`: POST, DELETE `{id}`, GetAll|all. `CaseEscalations/v1`: POST, GetAll|all.
  - `KnowledgeArticles/v1`: POST, PUT, DELETE `{id}`, page.
  - `Queues/v1`: POST, PUT, DELETE `{id}`, all. `QueueMembers/v1`: POST, DELETE `{id}`, GetAll|all.
  - `AssignmentRules/v1`: POST, PUT, DELETE `{id}`, all.
- Phase 5: final crawl (DONE, uncommitted; see "UI audit, phase 5" below).
- Decided by the user (2026-12-01): records seeded without an owner keep the ownership/visibility rule as is (their
  custom-fields 404 stays; real records always have an owner). The 24 `DYNAMIC` call sites in `scan-calls.js` (URLs
  built at run time) must be checked by hand in phase 5, so the app has zero failing calls.

## Running locally

- Run the API with the "http" launch profile.
- LocalDB (mssqllocaldb) is started manually from an admin PowerShell: `sqllocaldb start mssqllocaldb`
- Kestrel needs `Http1AndHttp2` in `appsettings.Development.json` for Swagger/Postman.
- Two EF contexts: `ApplicationDbContext` (CRM, `Data/Migrations`) and `AuthDbContext` (Identity, `auth` schema,
  `Auth/Migrations`). Every `dotnet ef` command needs `--context`. Build before `--no-build`.
- Dev sign-in (Development only): `POST /api/dev/token` with `{ "user": "manager" }`, `"rep"`, `"admin"` or `"portal"` returns an access
  token; send it as `Authorization: Bearer <token>` (Swagger has an Authorize button). The dev signing key is
  generated once at `%LOCALAPPDATA%\MyCRM\dev-jwt-signing-key.pem`.
- Real sign-in: `POST /api/auth/login` `{ email, password }` returns an access token and a refresh token; `/refresh`
  `{ refreshToken }` rotates it, and `/logout` `{ refreshToken }` ends the sign-in. Refresh tokens are stored hashed in
  `auth.RefreshTokens` and grouped into one session per sign-in. Reusing a rotated token revokes the session.
  Lifetimes: 14 days sliding, 30 days at most. 5 wrong passwords lock the account for 15 minutes. The anonymous
  `/api/auth/*` endpoints (not `/me`) allow 10 requests a minute per IP (`Authentication:RefreshTokenDays`, `:SessionMaxDays`, `:AuthRequestsPerMinute`).
  The dev users get a password only when one is configured, e.g.
  `dotnet user-secrets set DevAuth:UserPassword "<12+ chars>" --project Services/CRM` or env `DevAuth__UserPassword`.
  Never commit it.
- Refresh cookie (Phase 4b, opt-in, for browsers): send `X-Auth-Transport: cookie` on login, refresh and logout.
  - The refresh token then travels only in `mycrm_rt` (HttpOnly, `SameSite=Strict`, `Path=/api/auth`, expires with
    the token). The login and refresh bodies leave `refreshToken` out (`AccessTokenResponse`).
  - Refresh and logout read the cookie, falling back to a body token (to move a stored token over). A 401 on
    refresh, and logout, clear the cookie.
  - Without the header nothing changes: body tokens only, and the cookie is ignored (mobile, scripts, Postman).
  - The cookie is `Secure` unless `Authentication:RefreshCookieSecure` is `false`, which only Development may set
    (`appsettings.Development.json` does, for plain-HTTP localhost).
  - CORS allows credentials for `Cors:AllowedOrigins`, which must be exact origins (`*` stops the app), and exposes
    `Content-Disposition` (download file names, e.g. the audit export).
- `GET /api/auth/me` (Phase 4a): any signed-in user, staff or portal (policy `SignedIn`; API keys get 401). Not in
  the rate-limited anonymous group. It returns `userId`, `email`, `displayName`, `userType`, `roles` and
  `tenant { id, name, slug, status }`, plus `contactId` for portal users, read from the user and tenant tables with
  `no-store`. A token whose user is gone, locked out, or of another tenant or type gets 401 `UserUnavailable`; an
  inactive workspace gets 403 `TenantInactive`. The URL and headers never choose the tenant (`Auth/CurrentUser.cs`).
- Every endpoint requires a signed-in InternalStaff token (401 without one, 403 for another user type); only
  `/api/auth/*`, `/api/dev/token`, `/health`, `/health/ready`, Swagger and the local Hangfire dashboard are open. The frontend has no login yet: run the API with
  dev auto sign-in on to use it.
- Integration tests: `dotnet test Tests/CRM.IntegrationTests` (stop the running API first: it locks `CRM.exe`). They
  host the app in-process against its own LocalDB database `MyCrmTest` (created and seeded on the first run), never
  `MyCrmDev`.
- Dev auto sign-in (Development only, off by default): set `DevAuth:AutoSignInUser` to `manager`, `rep` or `admin` (e.g. env
  `DevAuth__AutoSignInUser=manager`) and requests without a token run as that user (response header
  `X-Dev-Auto-SignIn`); send `X-Dev-Anonymous: true` to stay anonymous. Set outside Development, the app won't start.
  `admin` (`admin@example.com`, `DevAuth.AdminUserId`) has `CRM.Admin` and a CRM profile in the dev tenant (both ensured on
  start, race-safe), so the admin pages work locally without a sign-up.

## Frontend (ClientApp)

- `ClientApp/` is the Angular 18 / PrimeNG 17 client: a copy of the reference frontend `D:\my work\-CRM` (never
  edit or commit there), as a plain standalone app (stock `@angular-devkit/build-angular` builders, no module
  federation config, no MSAL).
- `cd ClientApp; npm ci; npm start` (port 4236; `npm start -- --port 4200` also works, CORS allows both) or
  `npm run build`. Peer dependencies resolve strictly (no `.npmrc`, no `legacy-peer-deps`). `ng-apexcharts` is
  pinned to `~1.13.0`, the last release for Angular 18 with apexcharts 4; 1.14+ need Angular 19+, so move it
  together with an Angular upgrade. `package-lock.json` is tracked.
- API calls go through `getUrl()` (`src/environments/environment.ts`): `{base}/api/__tenant__/CRM/{entity}/v1/`. On
  localhost the base is `http://localhost:5041`.
- `environment.devAuthMode` (Phase 1 done): `'backend-auto-sign-in'` (development default: run the API with
  `DevAuth__AutoSignInUser=manager`; signed-out visitors pass the guards and use `localTenant`) or `'real'` (sign in
  through `/api/auth/*`). A production build is always `'real'` (`authMode()` in `core/interceptor/auth.utils.ts`).
- Auth core (`src/app/core`):
  - `AuthService` (`service/auth.service.ts`): login, refresh, logout, signup, confirmEmail, acceptInvite,
    forgotPassword, resetPassword; `restore()` runs as APP_INITIALIZER. Session = claims `sub`, `tid`, `utype`,
    `role`, `email`, `name`, `exp` (`auth/auth-session.store.ts`). The access token is kept in memory only
    (`currentAccessToken()` for plain functions such as `user-display.util.ts`).
  - Refresh token (Phase 4c): cookie transport only. Login, refresh and logout send `X-Auth-Transport: cookie` with
    `withCredentials`, and the token lives in the API's HttpOnly `mycrm_rt` cookie. Scripts never see it.
    - localStorage keeps only the flag `mycrm.auth.hasSession` ("1"), so `restore()` sends no `/refresh` for a
      signed-out visitor.
    - An older build's `mycrm.auth.refreshToken` is moved over once: `restore()` sends it in the body with the
      header, then deletes it.
    - Refresh is single-flight and runs under a Web Locks lock (`mycrm.auth.refresh`). The browser attaches the
      newest cookie once the lock is held, so two tabs never reuse a rotated token.
    - Proactive refresh about 60 s before expiry; a network failure keeps the sign-in.
  - Tabs: `AuthChannel` (`BroadcastChannel('mycrm.auth')`; without it, `storage` events on the flag) carries sign-in
    (with the user id) and sign-out. A tab follows a log out at once, and picks up a sign-in or a change of user by
    refreshing. All of this is in `core/auth/refresh-token.storage.ts`.
  - `AuthService.profile()`: `GET /api/auth/me`, cached per user (the auto-sign-in dev user too), dropped when the
    user changes or signs out. A failure isn't kept, and it never redirects (`SUPPRESS_AUTH_REDIRECT`).
  - `AuthInterceptor`: skips the anonymous auth endpoints (`ANONYMOUS_AUTH_PATHS`: login, refresh, logout, signup,
    confirm-email, forgot-password, reset-password, accept-invite; `/api/auth/me` gets the token), `/api/dev/*` and `assets/`; Bearer only to the API base; `__tenant__` ←
    `tid`; on 401 one shared refresh and one retry; refused → session ended and `/auth/login?returnUrl=` (not for
    `SUPPRESS_AUTH_REDIRECT` requests). 403s pass through and never sign out; `ErrorHandlerInterceptor` only logs.
  - Guards (`guard/auth.guard.ts`): `authGuard`, `staffGuard` (on every `/crm` page), `adminGuard` (`CRM.Admin`),
    `portalGuard` (on `/portal`), `guestGuard` (on `/auth/login`). Portal users are sent to `/portal`, staff on
    `/portal` to `/crm`.
  - `PermissionService`: every `CRM_PERMISSIONS` key is granted to staff, never to portal users; the API enforces
    visibility. `isAdmin()`: signed-in staff with `CRM.Admin` (false signed out); `admin$()` also covers auto sign-in
    (roles from `/api/auth/me`), used by Settings for the admin-only links. Specs use `provideAllPermissions(admin = false)` (`permission.testing.ts`) and `setAccessTokenForTesting()`.
- Auth screens (Phase 2 done; `pages/auth/auth.routes.ts`, standalone, PrimeNG): `/auth/login` (`?returnUrl=` kept
  only inside the user's own area, `safeReturnUrl`; 401, `TenantInactive`, 429 with a `Retry-After` countdown),
  `/auth/signup` (field errors from the API, 409 `SlugTaken`, "check your e-mail" on 202), `/auth/confirm-email`,
  `/auth/accept-invite`, `/auth/forgot-password` (same answer for every address) and `/auth/reset-password`. The
  e-mail link pages read `?userId=&token=`. They render in the app's one router outlet. `DefaultLayoutComponent`
  drops the header, sidebar and breadcrumb on `/auth/*`, so no page is created twice and nothing behind the form
  calls the API.
  - If the page after sign-in cannot be opened, the login page says so instead of reporting a failed sign-in.
- Customer portal (Phase 3 done; `pages/portal/portal.routes.ts`, standalone, PrimeNG): `/portal/cases` (the
  default), `/portal/cases/new` (subject ≤ 200, description ≤ 4000, priority Low/Medium/High), `/portal/cases/:id`
  (a 404, another customer's case or none, shows "not found"), `/portal/invoices` (read only) and `/portal/profile`.
  - `PortalService` calls `api/__tenant__/portal/v1/...` (`portalUrl`; the interceptor fills in `tid`). It caches
    `GET me` until the user changes.
  - `PortalLayoutComponent` is the portal's own header (navigation, contact name and e-mail, Log out).
    `DefaultLayoutComponent` renders no staff header, sidebar or breadcrumb on `/portal` either (`hidesStaffShell`),
    so no staff endpoint is called with a portal token.
- The header's `<app-user>` shows the session's name, e-mail and role (no roles: "Staff") and "Log out"
  (`AuthService.logout()`), then `profile()`'s current name, roles and workspace name. Signed out in auto-sign-in
  mode it shows the API's dev user from `/api/auth/me` and "Sign in". If the API doesn't answer, it says "Dev user
  (auto sign-in)".
- E-mail links (backend): `Frontend:BaseUrl` (Development default `http://localhost:4236`; unset elsewhere: no
  links) → `AccountEmailLinks` builds `{base}/auth/confirm-email|accept-invite|reset-password?userId=…&token=…`. The
  logging sender prints the link next to the JSON body in Development.
- Unit tests: `npx ng test --watch=false --browsers=ChromeHeadless` (without Chrome: set `CHROME_BIN` to Edge,
  `C:\Program Files (x86)\Microsoft\Edge\Application\msedge.exe`).
- Breadcrumb (Phase 4e): `<crm-breadcrumb>` (`layout/crm-breadcrumb`, standalone, PrimeNG `p-breadcrumb`) in the
  default layout. It shows a home link (`/`), then one step per primary route that adds URL segments and has a label.
  - The label is `data.breadcrumb` as written (a resolver may set it), or `data.breadcrumbKey` translated through
    ngx-translate (opt-in; it follows language changes).
  - Routes without a label (`/crm`, `/crm/leads`) add no step.
  - The last step is the current page (`crm-breadcrumb-current`). Styles are in `styles.scss` (`crm-breadcrumb`).
- No GNav packages are left. `snav-library` was removed in Phase 4f; `gnav-shared-lib` and
  `@angular-architects/module-federation` were removed earlier.
  - The grid is the local `app-custom-grid2` (`CustomGridComponent`, `shared/custom-grid`), with its model types in
    `shared/custom-grid/...`. The department, inbox, meetings and users pages type their `@ViewChild('customGrid')` with
    it.
    - After a delete the server confirmed, they call `deleteItem`. The in-dialog save path (`getSevedItems`) calls
      `addnewItem` / `updateItem`, though no dialog is wired to it today: add and edit open their own routes.
    - These calls change the rows in memory (new array) and keep the paginator's `totalRecords` in step.
    - Tests: `describeGridPageEdits` (`grid-page.testing.ts`) runs each page with the real grid.
  - The translation loader is `shared/translate-loader.ts` (`TranslateHttpLoader` defaults, `/assets/i18n/{lang}.json`).
  - `.snav-card` is just a CSS class in our own theme (`assets/scss`), not the library.

## Code

- CRM.Models has a `Task` entity; always fully qualify `System.Threading.Tasks.Task`.

## Dependencies

- `gnav-proto` is now a plain folder (no submodule).
- `BuildingBlocks.ServiceContracts` is not available and will be removed.

## Security TODO for the Auth phase

- The tenant in the URL (`{__tenant__}`) must match the tenant claim in the JWT; otherwise reject the request with 403.
- Record visibility: one rule, `CRM.Shared.RecordVisibility` (`IRecordVisibility` + `query.VisibleTo(...)`): own,
  direct reports' and managed department's records; all for role `CRM.Admin`; unowned records only for admins;
  ERP-synced Accounts/Contacts for everyone.
- Ownership (decided: option B): Account, Contact, Lead and Opportunity have one `OwnerId` column (`CRM.Shared.IHasOwner`),
  and visibility filters on it, not on `CreatedBy`. Existing rows were backfilled from `CreatedBy`; "0"/empty/empty-GUID
  creators give `NULL` (unowned). New rows get their creator as owner on save (`RecordOwnership.StampNewOwners`),
  never "0". Reassign: `PUT {Accounts|Contacts|Leads|Opportunitys}/v1/{id}/owner` `{ "ownerId" }`. An admin can assign
  any record to any user of the tenant; anyone else only their team's records, and only to their team. Records they
  can't see get 404. Lead/Opportunity `AssignTo` and Contact `Owner` are separate older fields that visibility ignores.
  Still to do: the same rule for Activities, Tasks/Calendar and Meetings; owner on create and in read DTOs; an
  "unassign" call; converted records inheriting the lead's owner.
- Schema drift: in the dev database `TenantId`/`CreatedBy` on Account/Contact/Lead/Opportunity are `nvarchar(max)`
  although the model says 250, so they can't be indexed. `OwnerId` is indexed alone for that reason.
- List views: always owned by a real user; owner or `CRM.Admin` may change them; legacy "0" views give 403.

## TODO

- Seeding (batch 8 done): seeded rows get deterministic per-tenant ids (`CRM.Shared.SeedIds`, a UUID v5 of tenant,
  kind and key), so every tenant can be seeded in the shared database, and re-seeding adds nothing. Code finds seeded
  rows by name or code, never by id: the first dev tenant still holds the old fixed ids. New opportunities without a
  state get the tenant's own Open state on save (`ApprovalStates.StampOpenState`). The module parameter's well-known id
  (`SdModuleParameterId`, used by the web client) is resolved to the tenant's row by name (`WellKnownModuleParameters`).
- Tenants (batch 9 done): the `platform.Tenant` table (id, name, slug, status, plan), read through `ITenantRegistry`
  (`CRM.Tenants.DatabaseTenantRegistry`, cached `Tenancy:CacheSeconds`, default 30). Change a tenant only through
  `TenantDirectory`, which clears the cache. Unknown tenant → 400 `TenantRequired`; `Suspended` or
  `PendingVerification` → 403 `TenantInactive` (requests, gRPC, sign-in and refresh). Startup seeding and jobs run
  for active tenants only. REST takes the tenant from `{__tenant__}` only; `X-Tenant-Id` counts only on gRPC calls.
  The `Tenants` section is a Development seed: missing rows are added, existing ones are left alone, and it is
  ignored elsewhere. Outside Development the table starts empty: tenants come from self-signup. Dev
  tenants: `4b129e86-…` (`dev`, the frontend's `environment.localTenant`, with dev users and dev data) and
  `8a3f6c2e-5d14-4b7a-9e01-2c6b8d4f7a93` (`dev2`, reference and sample data only).
- Self-signup (batch 10 done): `POST /api/auth/signup` `{ companyName, slug?, email, password, displayName? }`.
  - It creates the tenant (`PendingVerification`) and its owner (InternalStaff, `CRM.Admin`, unconfirmed e-mail) in
    one transaction, then seeds that tenant only.
  - It answers 202, the same 202 for an address that already has an account (nothing is created; no account
    enumeration). A taken slug gets 409 `SlugTaken`; without a slug, the company name's slug is numbered.
  - Development only: a new workspace's 202 also carries `devConfirmation { userId, token }` (never elsewhere, never
    for an existing address); `/auth/signup` then shows a "Confirm e-mail and activate workspace" button that opens
    `/auth/confirm-email`. The workspace still activates only through confirm-email.
  - `POST /api/auth/confirm-email` `{ userId, token }` confirms the e-mail, seeds the tenant again (idempotent), adds
    the owner's CRM profile and activates the tenant.
  - Limit: `Signup:PerHourPerIp` (default 5). `Signup:Enabled` turns it off.
  - Account e-mails go through `IAccountEmailSender`. The only implementation logs the confirmation (with the token,
    in Development only), so production needs a real sender first.
  - Startup seeds only the Development seed tenants. Every active tenant is re-seeded daily by the Hangfire job
    `ensure-tenant-reference-data`.
- API keys (batch 11 done): `auth.ApiKeys`, managed by workspace admins (`CRM.Admin`, policy `AuthPolicies.Admin`).
  - `POST api/{tenant}/CRM/ApiKeys/v1` `{ name, scopes, allowedOrigins?, expiresInDays? (365), rateLimitPerMinute? (60),
    leadOwnerUserId? (the creator) }` returns the key once (`mcrm_<10 hex>_<secret>`). `GET` lists the keys,
    `DELETE …/{id}` revokes one.
  - Only the prefix and the SHA-256 of the key are stored, and the hash is compared in constant time.
  - Callers send `X-Api-Key` (`ApiKeyAuthenticationHandler`): a SystemIntegration caller of the key's tenant, with
    `sub` = `apikey:{id}`. Ids with a colon are never record owners.
  - Answers: an invalid, revoked or expired key → 401 `InvalidApiKey`; another tenant's URL → 403 `TenantMismatch`;
    an inactive tenant → 403 `TenantInactive`; a missing scope or a staff endpoint → 403; an origin not allowed → 403
    `OriginNotAllowed` (`Origin`, else `Referer`); over the key's limit → 429.
  - A request with an `Authorization` header ignores `X-Api-Key`, and dev auto sign-in leaves `X-Api-Key` requests alone.
  - Scopes: `leads:create`.
  - Web-to-lead: `POST api/{tenant}/CRM/WebToLead/v1` `{ firstName, lastName, company, email|phone, title?, website?,
    description?, city?, country? }` goes through `CreateLead` (source "Web", owner = the key's owner, any origin
    under CORS) and always answers 202, also for a duplicate.
  - `UseRateLimiter` runs after authorization, so policies can partition by caller.
- Webhooks (batch 12 done): endpoints in `auth.WebhookEndpoints`, managed by workspace admins.
  - `POST api/{tenant}/CRM/Webhooks/v1` `{ name, provider }` returns the signing secret once (`whsec_…`) and the URL
    `/api/webhooks/{provider}/{id}`. `GET` lists the endpoints, `DELETE …/{id}` revokes one.
  - The secret is kept encrypted with Data Protection (purpose `MyCRM.Webhooks.Secret.v1`), because HMAC needs it.
    The key ring is in the database since A8 (see "WhatsApp and data protection keys").
  - Provider `generic`: `X-Webhook-Timestamp` (unix seconds) and `X-Webhook-Signature: v1=<hex HMAC-SHA256(secret,
    "{timestamp}.{raw body}")>`. Several `v1=` values are allowed while a secret rotates. `X-Webhook-Event` is optional.
  - The receiver checks in this order:
    1. unknown, revoked or wrong-provider endpoint → 404;
    2. missing headers → 401 `MissingSignature`; a timestamp more than `Webhooks:ToleranceSeconds` (300) from now →
       401 `TimestampOutOfRange`; a bad signature → 401 `InvalidSignature` (constant-time compare; the body is read up
       to `Webhooks:MaxBodyBytes` (256 KB, else 413) and not parsed);
    3. only then an inactive tenant → 403 `TenantInactive`;
    4. the delivery is recorded in `CRM.WebhookDelivery` of the endpoint's tenant, raw payload included, unique per
       (endpoint, signature): the same request again → 401 `ReplayedDelivery`. 202 `{ deliveryId }`.
  - Limit: `Webhooks:PerMinutePerEndpoint` (600). Deliveries are only stored; nothing processes them yet.
- Customer portal (batch 13 done): `api/{tenant}/portal/v1/...`, policy `AuthPolicies.Portal` (JWT, `utype`
  PortalCustomer).
  - A portal user is an Identity user of type PortalCustomer linked to a CRM contact (`auth.Users.ContactId`). They
    sign in with the normal `POST /api/auth/login`.
  - Every request re-reads the user and contact (`CRM.Portal.PortalAccess`): the user must exist, be of this tenant,
    have a confirmed e-mail (invitation accepted), not be locked out, and be linked to a contact of this tenant, else
    403 `PortalAccessUnavailable`. Unlinking or moving the contact applies at once.
  - Endpoints: `GET me` (the contact and its account), `GET cases`, `GET cases/{id}`, `POST cases` `{ subject,
    description?, priority? (Low|Medium|High) }`, `GET invoices`.
  - Scope: the contact's account (cases by `AccountId`, or by `ContactId` without an account). A record outside it →
    404. The views show only customer-facing fields.
  - New cases go through `CreateCase` with origin "Portal", status "New" and owner = the account's owner.
  - Portal tokens on staff or admin endpoints → 403, staff tokens on the portal → 403, no token → 401. The tenant
    filter applies (403 `TenantMismatch` / `TenantInactive`).
  - Dev portal user: `portal@example.com` (`0d5e7a01-…-000000000003`), linked to the dev tenant's first contact with
    an account. `POST /api/dev/token { "user": "portal" }`, or the login with `DevAuth:UserPassword`.
- Portal invitations and password lifecycle (done):
  - `POST api/{tenant}/CRM/Contacts/v1/{contactId}/portal-invite` (staff; `CRM.Portal.PortalInvitationEndpoint`). The
    contact must be visible to the caller (the contact list's rule, admins see all), else 404, also for another
    tenant's. No valid e-mail → 400 `ContactHasNoEmail`. Creates a PortalCustomer user (no password, unconfirmed) →
    202 Invited; again before acceptance → 202, a new link (security stamp changed, the old one stops working);
    accepted already → 409 `PortalUserActive`; an unlinked portal user of this tenant with that address is linked
    (200 Linked, or 202 Invited without a password); any other account with the address → 409 `EmailInUse`.
  - `POST /api/auth/accept-invite { userId, token, password }` → 200: full password policy, confirms the e-mail; then
    the normal login. Invalid/used token → 400 `InvalidInvitation`. Token: default provider, purpose
    "PortalInvitation", 24 h.
  - `POST /api/auth/forgot-password { email }` → always the same 202; a reset e-mail goes only to a confirmed user.
    `POST /api/auth/reset-password { userId, token, password }` → 204, revokes all the user's refresh tokens (reason
    `PasswordReset`; access tokens run out on their own); bad token → 400 `InvalidResetToken`. Reset tokens:
    `PasswordResetTokenProvider`, `AccountRecovery:ResetTokenMinutes` (60).
  - Limits per IP: forgot-password `AccountRecovery:ForgotPasswordPerHourPerIp` (5/hour); reset-password and
    accept-invite share sign-in's `Authentication:AuthRequestsPerMinute`.
  - E-mails go through `IAccountEmailSender` (`SendPortalInvitationAsync`, `SendPasswordResetAsync`); the logging
    sender prints the tokens in Development only. A real mail transport is still to do.

- Audit log (PRD v2.0, step 1 done; `Services/CRM/Audit`): `CRM.AuditLog`, one append-only row per event of a tenant.
  - Columns: `Action` (Create, Update, Delete, Login, LoginFailed, Logout, Export), `ActorType` (User, Portal,
    ApiKey, System), `ActorId`/`ActorEmail`/`ActorName` (copied at the time), `IpAddress` (the connection's; no
    proxy headers are read), `EntityName`/`EntityId`, `Changes` (JSON `[{ field, old, new }]`, values clipped to
    1,000 characters), `CorrelationId`, `CreatedAt` (UTC). Tenant filter and tenant stamping as for every aggregate.
  - Captured in `ApplicationDbContext.SaveChanges*` (`AuditCapture`), in the same save and transaction as the
    change: Create (every non-empty value), Update (only fields that really changed; none → no row), Delete (id
    and name). `TenantId`, `CreatedAt/By` and `LastModified*` never count. Not audited: `AuditLog`, `RecordHistory`,
    `WebhookDelivery`, `Notification`, `SendEmail`. No request → `System` (jobs).
  - **Bulk SQL on CRM entities (`ExecuteUpdate`/`ExecuteDelete`, raw SQL) skips the audit log: don't use it for
    changes users make.**
  - `AuditSuppression.Begin()` turns capture off; `TenantProvisioner.SeedAsync` uses it, so seeding writes nothing.
  - Sign-in (`IAuditWriter`, its own save in the user's tenant): `Login`; `LoginFailed` for a known user with a
    `Reason` (WrongPassword, plus `LockedOut: true` on the attempt that locks; LockedOut; TenantInactive); `Logout`
    once, when it ended a session. Unknown e-mails and unknown tenants write nothing; refreshes are not audited. A
    failed audit write fails the sign-in.
  - Append-only: the context throws on a changed or deleted `AuditLog` entry, and the trigger
    `CRM.TR_AuditLog_AppendOnly` (INSTEAD OF UPDATE, DELETE) fails any SQL that tries. A migration that alters the
    table must keep it. Rows are never deleted, also in `MyCrmTest`: tests find their rows by their own markers.
  - Read and export (step 2 done; `AuditLogEndpoint`, policy `Admin`): staff without `CRM.Admin` and portal tokens
    get 403, no token 401; an API key gets 401 too (the Admin policy reads bearer tokens only, as for ApiKeys/v1).
    Filters, all optional, on both: `from` (inclusive) and `to` (exclusive, ISO 8601, no offset = UTC), `actorId`,
    `action` (any case; unknown → 400), `entityName`, `entityId`; `from` ≥ `to` → 400.
    - `GET api/{tenant}/CRM/AuditLog/v1?…&pageIndex&pageSize` → `{ items, pageIndex, pageSize, totalItems,
      totalPages }`, newest first; `changes` parsed. Page size 50 by default, at most 200 (clamped, not refused).
    - `GET …/AuditLog/v1/export?…` → `audit-log-{yyyyMMdd-HHmmss}.csv`, UTF-8 with BOM, CRLF, streamed, newest
      first, one line per field change (a row without changes: one line, change columns empty). Columns: `AuditCsv.Header`.
      Cells starting with `=`, `+`, `-`, `@`, tab or CR get a leading `'`, then RFC 4180 quoting.
    - More rows than `Audit:ExportMaxRows` (50,000) → 400 `ExportTooLarge`, nothing audited. Otherwise an `Export`
      row (entity `AuditLog`, changes `filter.*` and `rows`) is saved before the file is sent. A file never holds its
      own Export row.
  - Admin page (step 3 done): `/crm/settings/audit-log` (`pages/CRM/settings/audit-log`, standalone, lazy, behind
    `adminGuard`; route in `SETTINGS_ROUTES`). Linked from the Settings page's "Administration" card, shown only when
    `PermissionService.isAdmin()`.
    - Filters: From / To (whole local days: To is sent as the next midnight, the API's exclusive `to`), action,
      actor id, record type, record id; Apply / Clear. PrimeNG lazy table, 50 a page (25–200), newest first.
    - "Export CSV" exports the applied filters. `AuditLogService.export()` takes the body as a blob (BOM untouched)
      and `FileDownloader` saves it. The name comes from `Content-Disposition` (CORS exposes it); if it can't be read,
      the client builds the same `audit-log-yyyyMMdd-HHmmss.csv` (UTC) name.
    - `auditErrorMessage()` reads problem bodies, blob ones too: `ExportTooLarge` shows the API's detail, validation
      errors their text, 403 "Only workspace administrators…". With dev auto sign-in the manager has no `CRM.Admin`:
      the guard lets them in and the page shows the API's 403.

- Custom fields (step 1 done; `Services/CRM/CustomFields`): `CRM.CustomFieldDefinition`, the fields a workspace adds
  to `Lead`, `Contact`, `Account` or `Opportunity`.
  - Columns: `EntityType` and `Type` (`Text`, `LongText`, `Number`, `Date`, `Checkbox`, `Picklist`; stored by name),
    `Key` (`^[a-z][a-z0-9_]{1,49}$`, unique per tenant + entity type, inactive fields included: unique index),
    `Label` (≤ 100), `Options` (Picklist only: JSON array, 1–100 distinct trimmed strings ≤ 100 chars), `IsRequired`,
    `SortOrder` (default: next in that type), `IsActive`, `HelpText` (≤ 250). Audited like any aggregate.
  - `GET api/{tenant}/CRM/CustomFieldDefinitions/v1?entityType=` → the active fields in display order, for any
    staff user (portal 403, API key 403). `includeInactive=true` is admin only.
  - Admin only (`Admin` policy: staff 403, API key and no token 401):
    - `GET …/{id}`.
    - `POST` → 201; key taken → 409 `KeyTaken`.
    - `PUT …/{id}` changes only what is sent (null keeps; `helpText: ""` clears). `EntityType`, `Key` and `Type`
      may only be sent back unchanged (else 400).
    - `DELETE …/{id}` → `{ outcome: "Deleted" }`, or `"Deactivated"` when the field has values
      (`CustomFieldUsage`; the values' foreign key also refuses deleting such a field).
  - At most `CustomFields:MaxActivePerEntity` (50) active fields per entity type: creating or reactivating beyond it
    → 409 `LimitReached`.
  - Values (step 2 done): `CRM.CustomFieldValue`, one row per filled-in field and record (`DefinitionId`,
    `EntityType`, `RecordId`, the field's `Key` copied). The typed columns are `TextValue` (Text ≤ 255, LongText
    ≤ 4,000, Picklist), `NumberValue` (decimal 18,4), `DateValue` (date) and `BoolValue`. A cleared field has no row.
    - `GET api/{tenant}/CRM/{Accounts|Contacts|Leads|Opportunitys}/v1/{id}/custom-fields` →
      `[{ key, label, type, options, isRequired, helpText, sortOrder, value }]`, the active fields in display order.
      Values: string, number (12.5), "yyyy-MM-dd", true/false or null.
    - `PUT` the same URL with `{ values: { key: value } }`: only the keys sent change; null or blank text clears.
      Values must fit their type exactly: a JSON number with ≤ 4 decimals and < 10^14; a date string yyyy-MM-dd; a
      JSON bool; a picklist option, any case, stored in the option's spelling. Unknown or inactive keys are refused,
      and a required field cannot be cleared (it may still be unset). One bad value → 400 `values.<key>`, nothing
      saved. A value equal to the stored one is accepted as is (a picklist value whose option was removed).
    - Staff only (portal and API key 403). The record must be visible to the caller by the lists' team rule, as for
      owner reassignment; otherwise 404, as for a missing record or another tenant's.
    - Audit: a save's value changes are one `Update` of the parent record (entity `Account`, …), with fields
      `cf.<key>`; never rows of their own.
    - Deleting a Lead/Contact/Account/Opportunity through the context removes its values in the same save
      (`CustomFieldCleanup`, before audit capture; only the record's Delete is logged). Bulk deletes skip this.
  - Admin page (step 3 done): `/crm/settings/custom-fields` (`pages/CRM/settings/custom-fields`, standalone, lazy,
    behind `adminGuard`; route in `SETTINGS_ROUTES`), linked from the Settings "Administration" card (admins only).
    - One tab per record type; the table lists every field (`includeInactive=true`) in display order with type,
      required flag, options and Active/Inactive.
    - Create / edit dialog: the key follows the label until typed; key and type are locked on edit (and not sent).
      Picklist options one per line (blank lines dropped), checked client side as the API does (1–100, distinct
      ignoring case, ≤ 100 chars). An edit sends `label`, `isRequired`, `helpText` (`""` clears) and, for a picklist,
      `options`.
    - Up / down arrows reorder: the fields whose place changed get `sortOrder` = their new index (one PUT each).
    - Activate / deactivate is `PUT { isActive }`. Delete asks first, then reports `Deleted` or `Deactivated` (values
      kept). `customFieldErrorMessage()` shows the API's detail for `KeyTaken` / `LimitReached` and its validation
      text; with dev auto sign-in the page shows the API's 403.
  - Detail pages (step 4 done): `<crm-custom-fields [entityType] [recordId] [readOnly]>`
    (`pages/CRM/shared/custom-fields`, standalone; `CustomFieldValuesService` → `GET/PUT …/{id}/custom-fields`) in
    its own card on the Lead, Contact, Account and Opportunity detail pages, before Files/Notes.
    - The card is hidden (`[style.display]` from the component's `isHidden`) while the type has no active fields;
      a read error shows in the card. Nothing is read for an id that is not a GUID. Read-only on a converted lead.
    - View: "—" when unset, Yes/No, dates as `mediumDate` in UTC (no shift), numbers grouped, and a stored picklist
      value no longer in `options` as "X (removed option)".
    - Edit: native editors per type (text, textarea, decimal text, `type=date`, checkbox, select). Values are checked
      as the API checks them (lengths, ≤ 4 decimals, < 10^14, real yyyy-MM-dd dates, options, a required field with a
      value cannot be cleared); only changed keys are sent, null clears, and an unchanged removed option is not sent.
    - The API's `values.<key>` reasons show on their fields; 404 "not found, or not visible to you", 401, 403, 409
      and offline have their own messages.
  - Still to do: create dialogs, list columns, import/export, lead conversion.

- Omnichannel inbox (step A1 done: data model only; `Services/CRM/Conversations`). Plan: A2 provider layer and
  webhook processing, A3 channel admin, A4 conversations API, A5 SLA sweep, A6 SignalR, A7 UI at
  `/crm/conversations` (`/crm/inbox` stays as it is); then B1–B3 Command Center; then real adapters (WhatsApp, then
  Email, Instagram, LinkedIn: A8–A11 done). Data protection keys are in the database since A8.
  - `CRM.ChannelAccount`: `ChannelType` (Sandbox, Email, WhatsApp, Instagram, LinkedIn), `Name`, `ExternalAccountId`,
    `Credentials` (encrypted with `ChannelCredentials`, data-protection purpose `CRM.Conversations.ChannelCredentials.v1`),
    `Status` (Connected, Disconnected, Error), `LastHealthCheckAt`, `LastError`, `FirstResponseSlaMinutes` (15).
  - `CRM.Conversation` (`IHasOwner`: `OwnerId` is the assignee; unassigned ones are for all staff in v1):
    `ExternalThreadId` unique per tenant + channel account, customer handle/name, `Status` (Open, Pending, Closed),
    optional `LeadId`/`ContactId`/`AccountId`/`OpportunityId`, last message time and preview, `FirstInboundAt`,
    `FirstResponseDueAt`, `FirstResponseAt`, `IsSlaBreached`, `UnreadCount`.
  - `CRM.ConversationMessage`: `Direction`, `ExternalMessageId` (unique per tenant + channel account when set: a
    redelivered message is stored once), `Body`, sender, `AuthorUserId`, `DeliveryStatus` (Received; Queued → Sent /
    Failed: Queued rows are the send queue), `ErrorMessage`. `ChannelAccountId` is copied from the conversation.
  - Enums stored by name. Delete rules: messages go with their conversation; a channel account with conversations
    or messages cannot be deleted; links are `NO ACTION` in the database and `ConversationLinkCleanup` clears them
    in the save that deletes the Lead/Contact/Account/Opportunity (audited as a Conversation update). Bulk deletes
    of linked records are refused by the database.
  - Audit: messages are never audited (`SkippedEntities`); `ChannelAccount.Credentials` is redacted (`[redacted]`
    for set, changed or cleared). Conversations are audited like other records.
  - Querying with `sqlcmd` needs `-I` (QUOTED_IDENTIFIER on) to write to these tables: they have filtered indexes.
  - Ingestion (step A2 done): `IChannelProvider` (verify webhook → body + dedupe key; parse payload → `InboundBatch`
    of `InboundMessage`; send; health) and `ChannelProviderRegistry` (singletons, `AddCrmConversations`). The only
    provider is `SandboxChannelProvider`: webhook provider `sandbox`, the generic HMAC check
    (`HmacWebhookVerification`, moved out of the receiver and shared with `generic`), payload
    `{ accountId, messages: [{ id, threadId, from: { handle, name? }, text, timestamp? }] }`.
    - Link: `ChannelAccount.WebhookEndpointId` (unique; the endpoint is in the auth schema, so no foreign key). An
      admin registers a `sandbox` endpoint (`Webhooks/v1`); the channel account is linked to it (`Channels/v1`, A3).
    - The receiver records the delivery, then processes it at once (`ChannelDeliveryProcessor`, not tied to the
      request) and answers `202 { deliveryId, status }`. `WebhookDelivery` got `Error`, `Attempts`, `ProcessedAt`;
      `Status`: Received (generic deliveries stay so), Processed, Failed (retried), Rejected (not retried: no linked
      account, unreadable payload `PayloadInvalid: …`, or another account `AccountMismatch: …`).
    - One save per delivery: conversation found or created by (account, thread), messages skipped when their provider
      id is known (or repeated in the payload), `LastMessageAt`/preview from the newest message, `UnreadCount` up, a
      closed conversation reopened, and on the first inbound `FirstInboundAt` = sent time (never later than now) and
      `FirstResponseDueAt` = that + `FirstResponseSlaMinutes`.
    - Auto-link on create only: the one Contact, else the one unconverted Lead, with that e-mail (any case) or phone
      (digits of Phone/Mobile, at least 7); several matches or none: unlinked.
    - Hangfire `retry-channel-deliveries` (minutely, per tenant): Received older than 1 minute and Failed with fewer
      than 5 attempts, oldest first, 100 at a time.
    - Audit: `Conversation.LastMessageAt`, `LastMessagePreview`, `UnreadCount`, `FirstInboundAt` are not audited, so
      inbound messages add no Update rows (a new conversation still has its Create).
    - Recorded payloads for tests: `Tests/CRM.IntegrationTests/Fixtures/Sandbox/*.json` (`{{placeholders}}`).
    - Dev auto sign-in leaves `/api/webhooks/…` alone (`UseDevAutoSignIn`): deliveries stay anonymous in every
      environment, so webhook-created conversations are unassigned and audited without a user.
  - Channel admin (step A3 done): `ChannelsEndpoint`, `api/{tenant}/CRM/Channels/v1[/{id}]`, all `Admin` policy.
    GET list/one, POST, PUT (partial: null = unchanged, `externalAccountId: ""` clears, `unlinkWebhookEndpoint`,
    `clearCredentials`; the type is fixed), DELETE (409 `HasConversations` while it has any), `POST {id}/health-check`
    (provider's health recorded; 409 `ProviderUnavailable` for types with no provider yet), `POST {id}/test-message`
    (sandbox only, else 409 `NotSandbox`; `{ text?, handle?, name? }`, thread `test:{handle}`, stored through
    `ChannelDeliveryProcessor.AddTestMessageAsync`, no webhook; sent by an admin, so the conversation is theirs).
    - Credentials are write-only: the view has `hasCredentials` and `credentialsHint` (`••••` + last 4, or
      `(unreadable)` when the key ring is gone). Never logged; audited as `[redacted]`.
    - Linking: an active endpoint of the workspace whose provider is the channel type's webhook provider (only
      Sandbox → `sandbox` today), not linked elsewhere (409 `WebhookEndpointInUse`, also on the unique index); else
      400 on `webhookEndpointId`. The view shows the endpoint's path and Active/Revoked/Missing.
    - Page `/crm/settings/channels` (`pages/CRM/settings/channels`, standalone, lazy, `adminGuard`; link in the
      Administration card): table with type, status, last check/error, reply target, full webhook address,
      credential hint, conversations; create/edit dialog (type locked on edit, endpoints offered: free ones for the
      type's provider, from `Webhooks/v1`), health check, sandbox test message dialog, delete dialog with the 409
      reason. There is no webhook endpoint page yet: endpoints are registered with the API.
  - Staff conversations API (step A4 done): `ConversationsEndpoint`, `api/{tenant}/CRM/Conversations/v1`, `Staff`
    policy (no token 401; portal tokens and API keys 403). Visible: unassigned conversations to all staff, assigned
    ones to the assignee's team (`VisibleTo` on `OwnerId`, all for CRM.Admin); anything else, or another tenant's, 404.
    - `GET` list: `status` (comma list), `channelAccountId`, `channelType`, `ownerId` or `unassigned`, `slaBreached`,
      `search` (handle, display name, preview), `pageIndex` (from 1), `pageSize` (≤100); newest activity first;
      `{ items, totalCount, pageIndex, pageSize }`. `GET {id}` = `{ conversation, messages }`; `GET {id}/messages`.
    - Messages are ordered by `CreatedAt`: for inbound ones the processor stores the customer's sent time there.
    - `POST {id}/replies` `{ text }` (≤10,000): outbound message, saved `Queued` then dispatched at once (A5); 201
      with its status after that (`Sent`, or `Failed` and retried). The first reply sets
      `FirstResponseAt`; after `FirstResponseDueAt` it also sets `IsSlaBreached` (never cleared). Updates last
      message/preview, unread to 0; does not assign. Closed: 409 `ConversationClosed`.
    - `POST {id}/assign` `{ ownerId | null }`: the owner reassignment rule (admin: anything, to a workspace user;
      others: unassigned or their team's, to their team; else 403 `NotYourTeam`). `close`, `reopen` (Open),
      `pending`, `mark-read` (not audited).
    - `PUT {id}/link` `{ recordType: Lead|Contact|Account|Opportunity, recordId }` (the record must be visible to the
      caller, else 400); `DELETE {id}/link/{recordType}`. `POST {id}/create-lead` `{ firstName?, lastName?, company?,
      email?, phone? }`: through `CreateLead` (validation, duplicate check → 409 `DuplicateLead`), linked in the same
      save, owned by the caller; defaults from the display name and handle, else "Not provided". 409
      `LeadAlreadyLinked`.
    - Message bodies are never logged or audited.
  - Outbound dispatch and SLA sweep (step A5 done):
    - `OutboundMessageDispatcher`: a reply is dispatched right after it is saved (own tenant scope, not tied to the
      request, as inbound processing) and by Hangfire `dispatch-queued-messages` (minutely, per tenant): Queued or
      Failed, `NextAttemptAt` due, `SendAttempts` < 5, 100 at a time. `ConversationMessage` got `SendAttempts` and
      `NextAttemptAt` (migration `AddConversationMessageSendQueue`; replies already queued were made due).
    - A claim (conditional update: attempts + 1, a 2-minute lease) comes before each send, only for a never-tried
      Queued message or a due one, so two runs never send a message twice. Sent: provider id kept, no next attempt.
      Failed: retried after 1, 2, 4, 8 minutes; for good (`NextAttemptAt` null) after 5 attempts, when the provider
      says `Retryable: false` (`ChannelSendResult`), or with no provider for the type (none since A11). The kept error is one line, the message text replaced by `[message]`, ≤1000 characters.
    - `ConversationSlaSweep`, Hangfire `check-conversation-sla` (minutely, per tenant): no first reply, not closed, not
      breached, `FirstResponseDueAt` ≤ now → `IsSlaBreached` (audited as a system update) and a CRM.Notification
      "Conversation SLA breached" (target Conversation/id): to the assignee; unassigned → the workspace's CRM.Admin
      staff users and managers (users someone reports to). Once per conversation (an existing one is not repeated).
      A late first reply marks the breach itself (A4), so the sweep never announces replied conversations.
    - Both jobs: `[DisableConcurrentExecution]`. Tests: `ConversationJobsFactory` swaps in a scripted sandbox provider
      and removes Hangfire's server, and the tests run the jobs themselves.
  - Real-time hints (step A6 done): SignalR hub `/hubs/crm?tenant={tid}` (`Services/CRM/Realtime/CrmHub.cs`).
    - Access: `Staff` policy (no token 401; portal tokens, API keys 403); then `CrmHubGate` (after authorization): the
      `tenant` query value is required (400), must be the token's `tid` (403 `TenantMismatch`) and active (403
      `TenantInactive`). `access_token` in the query string is read as the bearer token on `/hubs/crm` only (no
      Authorization header); everywhere else it is ignored. Dev auto sign-in leaves a hub request with its own
      `access_token` alone. `CloseOnAuthenticationExpiration`: a connection closes when its token expires.
    - Groups: `tenant:{tid}` and `user:{sub}` (lower case). Clients only listen. `ICrmRealtime` sends, after the
      save, never failing the change: `conversationUpdated { conversationId, reason, at }` (created, message,
      assigned, status, read, linked, slaBreached), `messageCreated { conversationId, messageId, direction, at }`,
      `messageStatusChanged { …, deliveryStatus }` to the workspace; `notificationCreated { notificationId,
      targetEntityName, targetEntityId, at }` to the user. Ids only, never message text: what a user may see is
      decided by the API when the screen reloads (a hint about another team's conversation reloads to a 404).
    - Hooks: inbound processing and the sandbox test message, replies, assign/status/read/link/create-lead, the
      dispatcher (status after each attempt), the SLA sweep (breach + notifications).
    - Client: `core/realtime/crm-realtime.service.ts` (`@microsoft/signalr` 8.0.17, pinned). `start()` follows the
      session (connects per tenant+user; signed out: disconnects; backend-auto-sign-in signed out: the dev tenant,
      no token), the current token on every (re)connect. SignalR reconnects (0/2/5/10/30 s); then polling: a
      `resync` every 30 s and a new try (1 s after a close); back online, `resync` 'reconnected'. `on(type)` for one
      kind. Started (and stopped on leaving) by the inbox page (A7).
    - Production: behind the reverse proxy (base `/api`) the client connects to `/hubs/crm` on the page's origin, so
      the proxy must forward `/hubs/crm` (and `/hubs/crm/negotiate`) to the API, WebSockets included: HTTP/1.1 with
      the `Upgrade` and `Connection: upgrade` headers passed through, and a read timeout longer than SignalR's
      keep-alive (15 s). Without it the client falls back to polling.
    - Tests: `RealtimeHubTests` (negotiate rejections; WebSockets with the query token and long polling with the
      header via TestServer; workspace and user isolation; token expiry closes), `Microsoft.AspNetCore.SignalR.Client`
      8.0.17 in the test project.
  - Inbox UI (step A7 done): `/crm/conversations` (standalone `pages/CRM/conversations/`, sidebar "Conversations";
    `/crm/inbox` is an older, unrelated page and stays). `conversations.service.ts` wraps Conversations/v1, names
    linked records (`CrmApiClient.getById`) and searches records to link (`CrmPageApi.page`, the lists' search,
    which also matches other fields such as addresses).
    - Left: filters status (default Open & pending) / channel type (staff cannot list channel accounts: Channels/v1
      is admin-only) / All-Mine-Unassigned / SLA breached / search (300 ms debounce); badges: channel, status,
      SLA (breached, overdue, due in N min, recomputed every 30 s), unassigned, unread. "Load more" grows the page.
    - Centre: messages oldest first, outbound delivery (Queued/Sent/Failed + error and retry time); opening (and a
      reload showing unread) marks read; composer with one draft per conversation, Ctrl+Enter; Closed: composer
      replaced by a notice and Reopen. `?id=` opens a conversation. Under 760 px the thread replaces the list.
    - Right: owner (CrmUsersService list + "Me"; Assign / Assign to me / unassigned), Mark pending / Close / Reopen,
      linked records with links to their detail pages and unlink, link by type + search, Create lead (optional
      overrides; empty fields come from the conversation).
    - Real time: every hint except `notificationCreated` reloads the list; hints for the open conversation and
      `resync` reload the thread (250 ms debounce). Reloads never touch drafts.
    - Tests: `conversations.service.spec.ts`, `conversations.component.spec.ts` (incl. the route), sidebar spec.
- Channel attribution (step B1 done): `Lead.SourceChannel` and `Opportunity.SourceChannel`, `nvarchar(20)` not null,
  default `Unknown`; canonical names in `Shared/SourceChannels.cs`: Unknown, Manual, Web, Sandbox, Email, WhatsApp,
  Instagram, LinkedIn (the channel types' own names). Not the marketing Lead Source lookup, which is unchanged.
  - Stamped: conversation create-lead → the conversation's channel type; web-to-lead → Web; any other create
    (Leads/v1, Opportunitys/v1, gRPC) → the `sourceChannel` given, else Manual. Edits: given → changes, not sent →
    kept. Values are normalized (any case, spaces/hyphens/underscores ignored, a few aliases: mail, website…);
    anything else is a 400 (validator, and again in the handlers for callers that skip it).
  - Conversion (`ConvLeadToOpport`): the deal it creates takes the lead's channel; a deal the client created for
    the conversion takes it too unless it has a real channel of its own (`ForConvertedOpportunity`: only Unknown or
    Manual are replaced; a lead with Unknown changes nothing).
  - Read DTOs: `LeadResult.SourceChannel`, `OpportunityResult.SourceChannel` (REST get/page/all; not in the protos).
  - Migration `AddSourceChannel` runs `SourceChannelBackfill.Sql` (idempotent, only Unknown rows, same tenant
    only): leads from their earliest linked conversation's channel, else Web for the "Web" lead source;
    opportunities from the lead converted into them, else a linked conversation, else Web for LeadSource "Web".
  - No (TenantId, SourceChannel) index: TenantId is nvarchar(max) on Lead and Opportunity.
  - Tests: `SourceChannelTests` (normalization, stamping, edits, conversion, isolation, backfill).
- Executive summary (step B2 done): `GET api/{tenant}/CRM/ExecutiveSummary/v1` (`Services/CRM/ExecutiveSummary/`).
  - Access: staff tokens; managers (direct reports, or a department they manage) and `CRM.Admin`; others 403
    `NotAManager`. Scope = RecordVisibility (team; all for admins; unassigned conversations count for everyone, as
    in the inbox). Opportunities and leads by `OwnerId`.
  - Filters: `from`/`to` (a date alone = its whole day; 400 if from > to) apply to the period figures: deals by
    close date (ClosedDate ?? ExpectedCloseDate ?? CreatedAt, as the dashboard), leads by CreatedAt, conversations
    by FirstInboundAt. `ownerId` (403 `NotYourTeam` outside a manager's team) and `channel` (SourceChannels,
    normalized; conversation channels only match conversations) apply to everything. Risk radar, open and
    breached-open counts are "now" and ignore the period.
  - `highValueThreshold`: query, else the workspace module parameter `HighValueThreshold` (a number), else 10000;
    `filters.thresholdSource` says which.
  - Pipeline per SourceChannel + totals: won/lost by stage name (PipelineStages: "won"/"lost"), the rest open;
    weighted = Amount × (Probability ?? stage probability)/100; win rate = won/(won+lost), null without closes.
  - SLA: median first response (inbound→first reply); within-SLA % over eligible conversations (answered, or past
    due unanswered; not-yet-due excluded). Speed to lead: lead CreatedAt → first outbound reply on a linked
    conversation or first Task/Activity on the lead, clamped at 0; untouched leads counted, not in the median.
  - Risk: breached non-closed conversations (count + 10 longest overdue); high value: `AwaitingReply` (open
    conversation on a high-value open deal, last message inbound) and `StalledOpportunity` (nothing logged — task,
    meeting, conversation message — nor created in 14 days); channel accounts Error/Disconnected (Error first).
  - Snapshot: conversations and leads per channel in the period; per rep (team, or the workspace's staff for an
    admin; names from auth.Users) open, breached-open, answered and average first response; unassigned open count.
  - Tests: `ExecutiveSummaryTests` seed a private workspace per test (platform.Tenant row + its own users, team,
    stages and records) so every figure is exact; DisposeAsync deletes every TenantId table's rows.
- Command Center UI (step B3 done): `/crm/command-center` (standalone `pages/CRM/command-center/`, sidebar
  "Command Center" after Dashboard; `executive-summary.service.ts` wraps ExecutiveSummary/v1).
  - Filter bar (from / to dates, owner, channel, high-value threshold) applied with Apply, cleared with Reset; kept
    in the page's query params (`from`, `to`, `ownerId`, `channel`, `threshold`, replaceUrl), so a drill-down and
    Back return to the same view. Owner choices = the team the API reports (`snapshot.reps`), remembered across
    filtered answers. The effective threshold and its source (set here / workspace setting / default) are shown.
  - Sections: pipeline KPIs + per-channel table + ng-apexcharts grouped bars (open, weighted, won); SLA & speed to
    lead (durations as "2 h 10 min"); risk radar (breached → `/crm/conversations?id=`, high value → the opportunity
    and, for AwaitingReply, the conversation; failing channel accounts → `/crm/settings/channels` for admins, a hint
    otherwise; admin = `scope.allRecords`); channel volume and per-rep table with the unassigned count.
  - Errors: 403 NotAManager (and any other 403), 401, 404 replace the page with a notice; NotYourTeam, 400, network
    and other failures show a banner and keep the last figures.
  - Tests: `executive-summary.service.spec.ts`, `command-center.component.spec.ts` (ApexCharts swapped for a stub;
    includes the route), sidebar spec.
- Command Center caching and live refresh (step B4 done):
  - API: `ExecutiveSummaryCache` (singleton, IMemoryCache, TTL 20 s). Key = tenant + the tenant's generation +
    user + admin flag + normalized filters (an omitted threshold = "workspace"), so callers and filters never share.
    Access and filter checks run before the cache. `refresh=true` recomputes. Header `X-Cache`: HIT / MISS / BYPASS.
  - Invalidation: `ApplicationDbContext.SaveChanges(Async)` bumps the current tenant's generation after a save that
    touched Lead, Opportunity, OpportunityStage, Conversation, ConversationMessage, ChannelAccount, Task, Activity,
    UserManagement, Department or ModuleParameter (`ExecutiveSummaryInvalidation`). ExecuteUpdate/Delete bypass it
    (≤ 20 s stale). Per API instance: with several instances another one's change shows after ≤ 20 s.
  - Page: starts `CrmRealtimeService` (stops on leaving, or when refused); `conversationUpdated`, `messageCreated`,
    `messageStatusChanged` and `resync` refresh the figures once per burst (1.5 s debounce) in the background, for
    the applied filters (unapplied edits stay in the form), after any user-started load. Header: Live / Offline,
    "Last updated" (generatedAt, seconds), "Updating…"; Refresh sends `refresh=true`. Lead/opportunity edits send no
    hints: they show on the next hint, the fallback poll's resync, or Refresh.
- WhatsApp and data protection keys (step A8 done; migration `AddDataProtectionKeysAndWhatsApp`):
  - Data protection (`Data/CrmDataProtection.cs`): key ring in `CRM.DataProtectionKeys` via
    `PersistKeysToDbContext<ApplicationDbContext>` (platform rows: no tenant filter or audit), application name
    `DataProtection:ApplicationName` ("MyCRM"). `DataProtection:CertificatePath`/`CertificatePassword` (a PFX) encrypt
    the stored keys; without it they are plain XML and a warning is logged outside Development. Values protected with
    the old file-based keys are unreadable: credentials show "(unreadable)", an old webhook endpoint answers 401
    `SecretUnreadable` (register a new one).
  - Config `WhatsApp` (the platform's one Meta app): `AppSecret`, `VerifyToken` (secrets: user secrets or env, never
    appsettings), `GraphBaseUrl` (graph.facebook.com), `ApiVersion` (v21.0), `TimeoutSeconds` (15). Without the two
    secrets the callback is 404.
  - Callback `/api/webhooks/whatsapp` (`Conversations/Meta/MetaPlatform.cs` `MetaCallback`, shared with Instagram; anonymous): GET echoes
    `hub.challenge` when `hub.mode=subscribe` and `hub.verify_token` matches (constant time), else 403. POST checks
    `X-Hub-Signature-256` (`sha256=` HMAC of the raw body with the app secret, constant time; 401) before reading JSON,
    splits by `metadata.phone_number_id` and routes each part to the one Connected WhatsApp ChannelAccount with that
    `ExternalAccountId` in any workspace (`IgnoreQueryFilters` lookup; unique filtered index
    `UX_ChannelAccount_ChannelType_ExternalAccountId_Connected`). The tenant comes from that row, never the payload.
    Each part is a WebhookDelivery in that tenant with `EndpointId` = the channel account id (`IRoutedChannelProvider`),
    dedupe key SHA-256(signature + number). Always 200 when signed: `{ recorded, duplicates, unrouted, ignored }`
    (unknown number, inactive workspace, status-only parts and Meta retries are dropped).
  - `WhatsAppChannelProvider`: ExternalAccountId = phone number id (digits, 5–32; it goes into Graph paths),
    credentials = access token. Inbound: text, button, interactive (button/list reply), image/video/document captions;
    no caption → "[audio]", "[document: name]"…; reactions/system skipped; wamid = message id, wa_id = handle and thread.
    Statuses are not recorded yet. Outbound: `POST /{v}/{id}/messages` text only, within 24 h of
    `Conversation.LastInboundAt` (new column, set on every inbound message); outside it, code 131047, other 4xx and
    bad/missing tokens fail for good; 429, 5xx, time-outs and throttling codes are retried. Health:
    `GET /{v}/{id}?fields=…` → Connected, else Error with Meta's message and code.
  - Channels API: a WhatsApp account can't link a webhook endpoint; its view has `callbackUrl`. Changing its
    ExternalAccountId or clearing credentials sets Disconnected (not routed) until a health check connects it; a number
    already Connected elsewhere makes the check Error ("already connected to another channel").
  - UI `/crm/settings/channels`: WhatsApp shows the callback URL (receiving / "check health to connect"), labels
    "Phone number ID" and "Access token", digits check; no endpoint picker.
  - Tests: `WhatsAppTests` (fake Graph `HttpMessageHandler`, recorded payloads in `Fixtures/WhatsApp`),
    `DataProtectionKeyTests` (a second host reads the first's values; a certificate encrypts new keys).
- Email channel (step A9 done; migration `AddConversationEmailThreading`; `Conversations/Email/`):
  - Account: ExternalAccountId = the mailbox address (validated, stored lower case); credentials = SMTP settings JSON
    `{ host, port (587), security: StartTls|None, username?, password?, fromName? }` (`EmailSmtpSettings.Parse`; 465 /
    implicit TLS refused). The view's credentialsHint is `user@host:port (Security)`, never the password.
  - Inbound: workspace endpoint, provider `email` (now in `WebhookProviders.All`), generic HMAC signature, linked to the
    channel as for sandbox. One normalized e-mail per delivery: `recipient` (must be the mailbox, any case), `messageId`
    (dedupe), `from` (`{address,name}` or `"Name <addr>"`), `subject`, `text` (else `html` → plain text: no
    head/script/style, block tags → line breaks, entities decoded), `inReplyTo`, `references` (array or string),
    `threadKey`, `date`. Thread = threadKey ?? first reference ?? inReplyTo ?? messageId; when that is new,
    `InboundMessage.RelatedMessageIds` (In-Reply-To + References) find the conversation by thread or by any stored
    message id of the account (our replies included). Mail from the mailbox itself is skipped. Auto-link by exact
    e-mail (existing rule).
  - `Conversation.Subject` (first e-mail's) and `LastInboundExternalId` (latest inbound message id, backfilled).
  - Outbound: `IEmailTransport` (`SmtpEmailTransport`, System.Net.Mail, quoted-printable text; replaced in tests). From
    the mailbox (fromName or channel name) to the customer, "Re: subject", `In-Reply-To` = LastInboundExternalId,
    `References` = thread + it, new `Message-ID <hex@mailbox-domain>` kept as ExternalMessageId. `SmtpErrors.Classify`:
    5xx, 530/534/535 (sign-in) and bad addresses are not retried; 4xx, time-outs and network errors are. Note
    System.Net.Mail goes on after a refused AUTH; the server's MAIL refusal (530) is what fails.
  - Health: TCP connect + 220 greeting, then QUIT (sign-in is proven by the first send).
  - UI: Email form has "Mailbox address" and SMTP fields (host, port, security, username, password, sender name) sent
    as the JSON credentials only when a host is typed (blank keeps the saved ones); email endpoint picker.
  - Tests: `EmailTests` (fake transport, `Fixtures/Email`), `SmtpTransportTests` (in-process fake SMTP server).
- Instagram channel (step A10 done; migration `AddInstagramConnectedRoute`; `Conversations/Instagram/`):
  - Shared Meta code (`Conversations/Meta/MetaPlatform.cs`): `IMetaAppSettings`, `MetaSignature` (X-Hub-Signature-256,
    was WhatsAppSignature), `MetaGraph` / `MetaGraphError` (calls, "{product} refused it: … (code N/sub)", retryable =
    429, 5xx, codes 1, 2, 4, 17, 32, 341, 613, …), `MetaCallback` (GET challenge + signed POST, routing by account id
    to the one Connected channel of that type in any workspace) mapped for WhatsApp and Instagram.
  - Config `Instagram`: `AppSecret`, `VerifyToken` (each falls back to the `WhatsApp` section's, the same Meta app),
    `GraphBaseUrl` (graph.instagram.com), `ApiVersion` (v21.0), `TimeoutSeconds` (15). Unconfigured → 404.
  - Callback `/api/webhooks/instagram`: `object=instagram`, split by `entry.id` (the receiving professional account =
    ExternalAccountId, digits). Unique connected index now covers WhatsApp and Instagram.
  - Inbound (`messaging[]`): message text, then attachments as "[image]" / "[video]" / "[audio]" / "[file]" /
    "[shared post]" / "[reel]" / "[story mention]" / "[sticker]"; postback → its title; `mid` = message id; sender
    IGSID = handle and thread (no name in the payload). Skipped: echoes (`is_echo` or sender = the account),
    `is_deleted`, edits, reactions, read/delivery receipts; a part with none of the rest is not recorded.
  - Outbound: `POST /{v}/{igId}/messages` `{ recipient: { id }, message: { text } }` (≤ 1000 characters), within 24 h
    of LastInboundAt; code 10 / 2534022 (or 2018278) = OutsideMessagingWindow, not retried, like other 4xx.
    Health: `GET /{v}/{igId}?fields=id,username`.
  - UI: "Instagram account ID" (digits, hint: not the @username), "Access token", callback URL.
  - Tests: `InstagramTests` (fake Graph, `Fixtures/Instagram`; includes the shared-app fallback).
- LinkedIn channel (step A11 done; migration `AddConversationCustomerEmail`; `Conversations/LinkedIn/`). Every channel
  type now has a provider (ProviderUnavailable is only defensive):
  - Account: ExternalAccountId = `urn:li:organization:{id}` (company page) or `urn:li:person:{id}`; credentials = the
    REST API access token. Config `LinkedIn`: `ClientSecret` (optional, secrets only), `ApiBaseUrl`
    (api.linkedin.com), `ApiVersion` (`LinkedIn-Version` header, 202411), `TimeoutSeconds` (15).
  - Inbound: workspace endpoint, provider `linkedin` (in `WebhookProviders.All`), linked as for email. Signed with the
    generic HMAC, or `X-LI-Signature: hmacsha256=<hex HMAC(client secret, body)>` when ClientSecret is set (else 401
    SignatureNotConfigured; dedupe = the signature). `GET /api/webhooks/linkedin/{endpointId}?challengeCode=` answers
    `{challengeCode, challengeResponse = hex HMAC(client secret, code)}`, 404 without ClientSecret.
  - Payload: `organizationUrn` (or `accountUrn`, must be the channel's) + `events[]`: `message` (`messageId`/`eventId`,
    `conversationUrn`/`threadId` = thread else the sender, `senderId`/`memberUrn` = handle, `senderName`, `text`,
    `attachments[].type` → "[image]" …, `createdAt` ms or ISO) and `leadGenForm` / `LEAD_GEN_FORM_RESPONSE`
    (handle = memberUrn else the e-mail, thread = threadId else the handle, `senderEmail`, `formName`,
    `answers[{question,answer}]` → body "[Lead Gen form] name / Email: … / Q: A", `submittedAt`). Other types and
    our own messages (sender = account) are skipped.
  - `InboundMessage.CustomerEmail` → `Conversation.CustomerEmail` (nvarchar 320): auto-link by it first (also when a
    later form brings it to an unlinked conversation); create-lead's e-mail fallback. Handles starting `urn:` are never
    phone-matched (`ChannelDeliveryProcessor.IsPhoneHandle`, also create-lead's phone).
  - Outbound: `POST /rest/messages` `{author, recipients:[member], body, thread?}` (+ `LinkedIn-Version`,
    `X-Restli-Protocol-Version: 2.0.0`), ≤ 8000 characters; id = `x-restli-id` header else body `id`. 401/403/404/other
    4xx not retried; 429, 5xx, time-outs, network retried. No member URN (form with only an e-mail) → not sent,
    "reply by e-mail". Health: org → `GET /rest/organizations/{id}`; person → `GET /v2/me` (id must match).
  - UI: "Organization URN" (hint, URN rule), "Access token", linkedin endpoint picker and hint.
  - Tests: `LinkedInTests` (+ `LinkedInUnconfiguredTests`; fake API = `FakeGraphApi`, `Fixtures/LinkedIn`).
- Omnichannel E-Commerce pass (2026-12-03, uncommitted; migration `ConversationCaseOrderAndFacebook`):
  - Why `/crm/conversations` was empty: nothing was broken. MyCrmDev had no channel accounts, so nothing had ever been
    ingested. `tools/omnichannel/` now seeds and checks it (see its README).
  - Facebook Messenger channel (`Conversations/Facebook/`): `ChannelType.Facebook` (appended; stored by name),
    webhook provider `facebook`, callback `/api/webhooks/facebook` (`object=page`, routed by `entry.id` = Page id,
    ExternalAccountId digits), credentials = Page access token, config `Facebook` (secrets fall back to `WhatsApp`,
    GraphBaseUrl graph.facebook.com). Reply `POST /{v}/{pageId}/messages` `{recipient, messaging_type: "RESPONSE",
    message}` ≤ 2000 characters within 24 h; health `?fields=id,name`. The connected-route unique index now covers
    WhatsApp, Instagram and Facebook. `SourceChannels.Facebook` (aliases fb, messenger).
  - Instagram and Facebook share `Meta/MetaMessengerProvider.cs` (abstract `MetaMessengerProvider<TOptions>` +
    `MetaMessenger` statics); `InstagramChannelProvider` is a thin subclass with the same public constants.
  - Conversation links: `CaseId`, `OrderId` (FKs ClientSetNull, cleared by `ConversationLinkCleanup` on delete);
    `ConversationLinkType` Case and Order (cases and orders have no owner visibility: any of the workspace's).
    The view adds `caseId`, `orderId`, `subject`.
  - `POST {id}/create-case` `{ subject?, description?, priority? }`: through CreateCase. Subject = body, else the
    e-mail subject, else "{Channel} conversation with {customer}". Description = "{customer} wrote:\n{latest inbound}".
    Priority Low/Medium (default)/High (else 400); Origin = the channel name; the linked contact and account; owner =
    the caller. 409 `CaseAlreadyLinked`.
  - `POST {id}/create-contact` `{ firstName?, lastName?, email?, phone?, accountId? }`: through CreateContact under the
    body's account, else the linked one (none → 400 accountId; not visible → 400). The account is linked too. 409
    `ContactAlreadyLinked`. Note: CreateContact ignores the command's Id and saves on its own, so the link uses the
    id it returns, set after it ran.
  - UI: Facebook in the channel settings (Page ID, Page access token) and the Command Center channels; inbox link types
    Case and Order (names read from their page filtered by Id; routes `/crm/leads/service/cases/:id`,
    `/crm/orders/:id`). Cards: Create contact (asks to link an account first) and Create case (subject, description,
    priority). Nameless Facebook/Instagram customers show as "Facebook customer ·1234" (`anonymousCustomer`). Case
    origin lists gained WhatsApp/Facebook/Instagram/LinkedIn.
  - Tests: `FacebookTests` (4), `ConversationsEndpointTests` +3 (Case/Order link and cleanup, create-case,
    create-contact); Karma specs for the service, component and `anonymousCustomer`.
  - Local harness `tools/omnichannel/`: `mock-providers.js` (mock Graph API :5099 + SMTP sink :2525, `#fail` refuses),
    `start-api.ps1` (local Meta secrets, Graph → mock), `seed-ecommerce.js` (4 channels + Sara Khalil/NT-10482,
    16 signed deliveries = 4 E-Commerce scenarios × 4 channels; `--fresh`), `check-inbox.js` (42 API checks),
    `ui-inbox.js` (browser pass, fails on console errors or failed API calls). Outputs are git-ignored.
    Seeded records must belong to the inbox user (GET by id is not team-limited, linking is).
- Real channels in local dev (2026-12-03, uncommitted; no migration; MailKit 4.18.2 added, since 4.8.0 had an advisory):
  - Keys (user-secrets id `mycrm-crm-api`; never appsettings): `WhatsApp:AppSecret`, `WhatsApp:VerifyToken` (Facebook and
    Instagram fall back to them: one Meta app), optional `Facebook:*` / `Instagram:*`, `Webhooks:PublicBaseUrl` (the
    tunnel; only shown in Live setup and used by its self-test). Channel tokens and SMTP/IMAP passwords are channel
    credentials (encrypted in the DB), not user-secrets.
  - `tools/omnichannel/configure-real-channels.ps1` writes those keys into the user-secrets file directly. Values come
    from hidden prompts or `MYCRM_*` env vars, never a command line; a generated verify token goes to the clipboard,
    never printed. Switches:
    - `-Start`: clears the mock env vars, uses the real Graph API, dev auto sign-in as `-DevUser`.
    - `-Channels`: creates or updates channels through Channels/v1 and checks their health.
    - `-Show`: key names only.

    See README "Real accounts in local dev".
  - IMAP inbound (`Conversations/Email/EmailInbox.cs`):
    - Settings: an optional `imap` object in the Email channel credentials: `host`, `port` (993), `security`
      SslOnConnect|StartTls|None, `username`, `password`, `folder` (INBOX). The hint adds " · IMAP u@host:port".
    - `IEmailInbox`: MailKit `ImapEmailInbox`. It fetches with BODY.PEEK, so only stored mail is marked read.
    - `EmailInboxPoller` runs from Hangfire `poll-email-inboxes` (every minute, per tenant, for Connected Email channels
      with IMAP) and from `POST Channels/v1/{id}/poll-inbox`.
    - What it reads: unread mail delivered since the later of channel creation and now minus 2 days, at most 50 per
      poll.
    - How each mail is stored:
      - converted to the webhook JSON (`ToInbound`);
      - parsed by EmailChannelProvider, which threads by In-Reply-To/References and skips our own mail;
      - stored with `ChannelDeliveryProcessor.AddInboundAsync`, deduped by Message-ID. The sandbox test message uses
        the same method.
    - The health check also signs in to IMAP.
    - Providers: Outlook.com and M365 need OAuth (not supported); Gmail with an app password works.
  - Live setup (`ChannelLiveSetupEndpoint`, admins only):
    - `GET Channels/v1/live-setup` returns the public base URL and, per Meta product:
      - callback path and URL;
      - whether the secrets are configured and from which section (never their values), plus the missing keys;
      - the Graph base URL and whether it is local (the mock);
      - its channels;
      - activity from `LiveChannelActivity` (a singleton, in memory): Meta verification accepted or refused,
        deliveries with counts, refusals with their reason, the last unrouted account id.

      Per Email channel it returns the inbound mode and the last poll.
    - `POST live-setup/{product}/test-callback`: the server GETs `{PublicBaseUrl}{callback}` with hub.mode=subscribe,
      the verify token and a challenge, and explains 200/403/404/502. It uses HttpClient `LiveSetupSelfTest` (15 s) and
      sends `ngrok-skip-browser-warning`.
    - MetaCallback records the activity.
  - UI (Settings › Channels):
    - Live setup panel: callback URLs with Copy, "Test through the tunnel", verification, deliveries, refusals, the
      unrouted-id hint, a mock warning, and e-mail polls.
    - IMAP fields in the Email form. A blank username or password means the SMTP one; SMTP and IMAP are saved
      together.
    - A "Check inbox now" row action.
  - Tests: `EmailImapTests` (fake inbox; that host runs no Hangfire server), `LiveSetupTests` (the self-test goes
    through the TestServer handler), and channels component specs.
- No-Code list views, batch 1 (2026-12-03, uncommitted; migration `ListViewColumnsSortAndDefault`):
  - Server: `ListView` gains `ColumnsJson` (a JSON array of column keys, at most 4000 characters), `SortField` (at
    most 64) and `SortDirection` (asc|desc).
    - API fields `columns` (string[]), `sortField` and `sortDirection` on Create, Update and GetAll. The result is built
      by `ListViewResult.From`, not Mapster.
    - Validation (`ListView/ListViewLayout.cs`): at most 60 columns; keys match `^[A-Za-z][A-Za-z0-9_.]*$` and are at
      most 64 characters; no key twice; a direction only with a field. A broken rule is a 400 naming Columns,
      SortField or SortDirection.
    - Update: a `null` columns/sortField keeps what the view has, so gRPC and old clients never wipe it. `[]` and `""`
      clear back to the page defaults.
    - An old or unreadable ColumnsJson reads as `[]`.
  - Per-user default view:
    - Entity `ListViewDefault` (UserId, EntityType, ViewKey), unique on TenantId + UserId + EntityType.
    - `GET ListViews/v1/default/{entityType}` returns `{entityType, viewKey}`. `PUT ListViews/v1/default` takes
      `{entityType, viewKey}`; a null viewKey unpins.
    - ViewKey is either the id of a saved view of that type the caller can see (anything else is a 404) or
      `builtin:<the page's name>` (any other text is a 400).
    - A pinned view that was later deleted or unshared reads as null. Pinning never changes a shared view.
  - Client, `shared/list-columns.ts`:
    - `ListColumn` definitions.
    - `ColumnLayout`: the visible columns in order. Locked columns always show. `keys()` returns [] while the page
      shows its defaults.
    - `listCellText` for plain cells.
  - Client, `shared/column-picker/`:
    - `crm-column-picker`: a p-pickList dialog with Apply and Reset.
    - `crm-list-view-pin`: the pin beside the title.
    - `crm-list-view-menu`: the gear (New, Clone, Rename, Save Filters, Columns & Sort, Sharing, Select Fields,
      Delete). Used by Opportunities and Cases.
  - `ListViewController`:
    - Page hooks:
      - `readLayout` / `applyLayout` (columns + sort). applyLayout runs before applyFilters, which reloads the list.
      - `openBuiltIn` and `selected` (sets the title).
    - What gets saved: New, Clone and "Save Filters, Columns & Sort" save the layout. A page without readLayout
      (Campaigns) saves filters only.
    - Leaving a saved view for a built-in one restores the default columns and sort.
    - Pinning: `pinned`, `isPinned`, `togglePin`. The pinned view opens once both the views and the pin are read. It
      opens on a microtask (never while the page is being built) and only if the user has not already chosen a view.
    - `columnsChanged()` shows a toast saying how to keep the columns.
  - Pages: each has `static COLUMNS` and `columns = new ColumnLayout(...)`. The header and cells are `*ngFor` over
    `columns.visible`, with an `ngSwitch` per key.
    - Leads: Name locked; columns can be added for industry, website, address, employees and revenue.
    - Accounts.
    - Contacts: the dummy SAli/Ali users list is removed; New Contact's owner shows the signed-in user.
    - Opportunities: moved onto the controller. Saved views are in the view picker; the fake local rename and pin are
      removed; the Total row spans from the layout.
    - Cases: moved onto the controller; Case Number and Subject locked. New server sort by Subject, Status, Priority,
      CreatedAt and Origin.

    Built-in view keys: the `activeListView` values on Leads, Accounts, Contacts and Opportunities; the view names on
    Cases.
  - Tests:
    - Automated: `ListViewLayoutTests` (10), `list-columns.spec`, `column-picker.component.spec`, the controller and
      service specs, and the page specs.
    - Live check, 29/29 with no failed calls:
      - a scratch script seeds a view per page, pins it, then checks title, columns, pin and reload;
      - a UI flow on Opportunities: picker → sort → New → pin → reload.
- Production readiness (step P1 done; `Services/CRM/Health/`, `DEPLOYMENT.md`, `deploy/nginx.conf`,
  `appsettings.Production.json`):
  - `GET /health` (liveness, no checks) and `GET /health/ready` (checks `database`, `migrations` of both contexts,
    `dataProtection` protect/unprotect round-trip; tag `ready`): anonymous, rate limited 120/min per IP (policy
    `health`), JSON `{status,totalDurationMs,checks[{name,status,durationMs,description}]}`, 200 / 503, `no-store`.
    Descriptions are fixed text; a check that throws says "The check failed; see the server log." (never the message).
  - `SecurityHeaders`: `X-Content-Type-Options: nosniff`, `X-Frame-Options: DENY`, `Referrer-Policy: no-referrer` on
    every response (set in `OnStarting`, so exception-handler and status-code-page responses keep them). HSTS: nginx.
  - `UseForwardedHeaders` (X-Forwarded-For/-Proto, ForwardLimit 1): loopback proxies trusted by default,
    `ForwardedHeaders:KnownProxies` / `KnownNetworks` (CIDR) for others, so per-IP rate limits see clients.
  - DevAuth guard unchanged (throws outside Development); now covered by `DevAutoSignInGuardTests` (Production,
    Staging). Outside Development `/api/dev/token` is unmapped (401 from the default policy).
  - `appsettings.Production.json`: empty secrets, safe defaults, Serilog compact JSON to the console. It is loaded
    by Production test hosts too (`EnvironmentApiFactory`: Production + a one-line RSA PEM signing key, which works).
  - Tests: `ProductionReadinessTests`, `ReadinessFailureTests` (a throwing check: 503, nothing leaked),
    `HealthRateLimitTests`, `DevAutoSignInGuardTests`.
- AI assist backend (step AI1 done; `Services/CRM/Ai/`, `Conversations/ConversationAiEndpoint.cs`; no UI yet = AI2):
  - Config `Ai`: `Provider` None (default) | OpenAI | AzureOpenAI, `ApiKey` (secret), `Endpoint` (OpenAI base incl.
    /v1, default api.openai.com/v1; Azure resource URL), `Model` (Azure: deployment), `ApiVersion` (Azure), `MaxTokens`
    600, `TimeoutSeconds` 20, `RequestsPerMinutePerUser` 30. A provider without key (Azure: endpoint) → `NullAiProvider`
    + warning.
  - `IAiProvider.CompleteJsonAsync(AiPrompt)` → `AiCompletion` (JSON object or `AiFailure` None/NotConfigured/Timeout/
    Upstream/InvalidResponse, detail without key or text). `OpenAiCompatibleProvider`: `response_format json_object`,
    temperature 0.2, reads `choices[0].message.content` (```json fences ok); logs provider/status/ms only; HttpClient
    `AiProvider` with all logged headers redacted.
  - `POST …/Conversations/v1/{id}/ai/summarize` → `{summary[1-5], intent, urgency Low|Medium|High}`;
    `…/ai/suggest-reply` `{tone?: professional|friendly|concise}` → `{draftReply}` cut to the channel limit
    (Instagram 1000, WhatsApp 4096, LinkedIn 8000, else 10000). Staff; same visibility as the conversation (404);
    linked Contact/Lead/Opportunity only if visible; rate limit policy `ai` per tenant|user (429). Errors: 503
    AiNotConfigured (checked before the lookup), 504 AiTimeout, 502 AiUpstreamError / AiInvalidResponse, 409 NoMessages.
  - `ConversationAiContext`: last 20 non-failed messages, 1000 chars each, 8000 total (oldest dropped), control and
    bidi characters removed, `<<<`/`>>>` defused, inside `<<<CONVERSATION … CONVERSATION>>>` with guardrails in the
    system prompt; customer by display name only (no handle/e-mail/phone). Nothing saved → nothing audited.
  - Tests: `ConversationAiTests` (fake HTTP = `FakeGraphApi`, `CapturingLogSink` via DI `ILogEventSink`),
    `AzureConversationAiTests`, `ConversationAiUnconfiguredTests`.
- AI assist UI (step AI2 done; `/crm/conversations`):
  - `ConversationsService.summarize(id)` / `suggestReply(id, tone)`; `aiProblem(error)` → `unavailable` (503: buttons
    off for the visit, calm `role=status` note in the AI card), `wait` (429), `empty` (409 NoMessages), `error`
    (502/504/404/0). Notices are blue/neutral, never the red `cv-error`; shown next to the action (card or composer).
  - Right pane "AI assist" card: Summarize thread → bullets, intent, urgency badge (High danger, Medium warn, Low info).
    Composer: tone select (Professional/Friendly/Concise) + Suggest reply → a preview with "Insert into reply"
    (`insertSuggestion`: the draft if empty, else appended after a blank line, cut to 10 000) / Discard; nothing is
    sent by itself. Not on a closed conversation. State resets per conversation; late answers are dropped.
- AI executive brief (step AI3 done; `ExecutiveSummary/ExecutiveBrief.cs`, `Ai/AiResults.cs`):
  - `POST …/ExecutiveSummary/v1/ai/brief` `{from?, to?, ownerId?, channel?, highValueThreshold?}` → `{headline,
    priorities[1-5], riskWatch}`. 503 AiNotConfigured first; then `SummaryAsync` (same managers/admins access, filter
    validation, NotYourTeam, visibility and 20 s cache as GET; it now returns (Problem, View, Status)); rate limit
    policy `ai`; 504 / 502 via `AiResults.ProblemFor` (shared with ConversationAiEndpoint, also `AiJson` helpers).
  - `ExecutiveBriefContext.Render`: `<<<METRICS … METRICS>>>` with scope, period/filters, pipeline totals + by channel,
    SLA and speed to lead, risk aggregated (breached by channel type, unanswered, worst overdue; stalled / awaiting
    counts, amounts, channels, longest inactivity; channel accounts as "Type Status n"), volumes, team totals. Never
    customer / deal / owner / channel-account names, handles, ids or error text. Log: "AI executive brief: {Outcome}".
  - UI: `/crm/command-center` card "AI executive brief" (first in the grid): Generate brief / Regenerate for the
    applied filters (`ExecutiveSummaryService.brief`, `briefBody`), headline, numbered priorities, risk watch.
    `briefProblem`: 503 → calm note, button off for the visit; 429 wait; 502/504/other → neutral note. Applying or
    resetting filters clears the brief; live refreshes keep it. Not shown when the page is refused.
  - Tests: `ExecutiveBriefTests` (own tenant, planted names never in the prompt), `ExecutiveBriefUnconfiguredTests`.
- Workflow automation (step WF1 done; `Services/CRM/Workflows/`, migration `AddWorkflowRules`):
  - `CRM.WorkflowRule` (name, `IsEnabled`, `Trigger`, `Conditions` JSON, `Action`, `ActionConfig` JSON, `ExecutionOrder`,
    `LastAssignedUserId` = round-robin cursor, moved by conditional `ExecuteUpdate`, not audited); audited like records.
    `CRM.WorkflowExecutionLog` (rule id + copied name, trigger, action, `EntityType` Lead|Conversation, `EntityId`,
    `Status` Succeeded|Skipped|Failed, `Summary` = fixed text + ids, never message text, customer data or exception
    messages); not audited. Only rules whose conditions matched are logged.
  - Triggers: `LeadCreated` (queued by `CreateLead` in `WorkflowEventQueue`, run by `WorkflowDispatchBehavior` after
    the outermost command commits: every lead path) and `InboundMessageReceived` (`ChannelDeliveryProcessor` after its
    save: one event per conversation per delivery, its newest message). `WorkflowRunner` runs them in their own tenant
    + DI scope, never failing the caller; events raised during a run are ignored (`WorkflowExecutionScope`).
  - Conditions (all must match, ≤ 10, `WorkflowDefinitions`): lead `sourceChannel company title industry country city
    email` (text) / `amount` (number); inbound `channelType channelAccountId messageText` / `isNewConversation
    isAssigned isLinked` (flag). Operators: text equals/notEquals/contains/startsWith/isEmpty/isNotEmpty (any case),
    number equals/notEquals/greaterThan/lessThan/isEmpty/isNotEmpty, flag isTrue/isFalse. Stored normalized.
  - Actions: `AssignOwner { mode Specific|RoundRobin, userId?, userIds? (none: all), onlyIfUnassigned (true) }` (a lead
    once per event: later AssignOwner rules Skipped; conversations only if unassigned); `CreateFollowUpTask { subject,
    dueIn, dueUnit Hours|Days, assignTo RecordOwner|Specific, userId? }` (Task linked to the lead, or `Task.ConversationId`
    (new) + the conversation's records); `SendAutoReply { text ≤ 1000, cooldownMinutes (1440) }` (inbound only; Queued
    with `ConversationMessage.WorkflowRuleId` (new), dispatched at once; not a first response for the SLA).
  - Loop guards: an inbound message equal (any case) to an automated reply of the last hour in that conversation runs
    no action (Skipped); cooldown per rule + conversation; ≤ 3 automated replies per conversation per hour.
  - Assignable users = active staff (`WorkflowStaff`: InternalStaff of the tenant, confirmed e-mail, not locked out),
    checked on save (400) and at run time (Failed). Each rule's changes + its log row are one save; a failure clears
    only that rule. Changes are audited as System `workflow:{ruleId}` / "Workflow: {name}" (`AuditActorOverride`).
  - API `api/{tenant}/CRM/Workflows/v1`: `GET` → `{ items, canEdit }`, `GET {id}`, `GET logs?ruleId&status&take(50,
    ≤ 200)`, `GET assignees` for admins and managers (else 403 NotAManager); `POST`, `PUT {id}` (null keeps; trigger,
    conditions and config re-checked together; a new config resets the cursor), `DELETE {id}` (logs kept) Admin only.
    ≤ 100 rules (409 LimitReached). Default order = trigger's max + 10.
  - UI `/crm/settings/workflows` (`pages/CRM/settings/workflows`, standalone, no adminGuard; link in Administration):
    rules table (trigger, conditions, action with user names, order, last run, on/off switch), create/edit dialog
    (conditions editor, per-action fields, client checks as the API's), delete dialog, recent runs (rule/status filters,
    summaries with names, links to the lead / `/crm/conversations?id=`). Managers: read-only (`canEdit`).
  - Tests: `WorkflowTests` (own tenant; ConversationJobsFactory's scripted sandbox), `workflows.*.spec.ts`.
- Missing lookups (standalone backend: Labels gRPC-only, no LabelAssignments page, no GNavHR): `shared/missing-endpoint.ts`
  `isMissingEndpoint` (404). Labels reads → empty (`emptyWhenNotFound`); `CrmUsersService` keeps the empty result
  after a 404 (other errors still retried); `LookupListService` remembers 404 URLs (`markEndpointMissing`) and answers
  empty without a request or console warning. Other failures behave as before.
  - Sub-panels and lists (UI polish pass): many entities have no REST route here (gRPC only, or other route names:
    Notes, Attachments, RecordHistories, OpportunityProducts, Quotes, Orders, Invoices, Cases, Contracts,
    CampaignMembers, ModuleParameter…). `isUnavailableEndpoint` = 405, or a 404 that is only the framework's status
    page (no body, or title/detail "Not Found"); a handler's own 404 ("No conversation …", title `NotFound`) is not.
    `postGetAll` (neither route) → `{ items: [] }`; `CrmPageApi.page/count/action/pageFromAll` → empty page, unless
    `{ strict: true }` (record reads by id: Orders, Quotes, Contracts `get`, which keep their errors). So panels show
    their empty state, not "could not be read: Not Found". Settings: no endpoint → "nothing to set".
    `ErrorHandlerInterceptor` logs unavailable endpoints with `console.debug`; `quietUnlessUnavailable` for page logs.
- UI audit (zero dead UI), phase 1 of 5 done: removals and standard routes.
  - MyCRM is standalone only. Removed: the ERP integration mode (`CrmIntegrationModeService`, `erp-documents`; the
    "From ERP / Created in CRM" list switch is gone, `shared/list-scope.ts` keeps All/Mine), Send to ERP (accounts,
    quotes), ERP quotations on a deal (select, link/unlink, make main), ERP orders/quotations panels, the ERP customer
    section (`accounts/erp-customer/`), the quote warehouse, Calendar holidays (GNavAttendance), Users "Sync from HR",
    the HR-link check on Users/Departments, and the Marketing pages. Settings hides `EXTERNAL_PARAMETERS`.
  - Standard REST routes on the existing endpoints (extra `[HttpPost("~/api/{__tenant__}/CRM/...")]`, verb-named
    routes kept): `{AccountTypes,AccountClassifications,AccountLifecycleStatuses,ActivityPrioritys,ActivityStates,
    ActivityTypes,OpportunityState,OpportunityTypes,TaskPrioritys,Currencies}/v1/all`, `LeadSources|LeadStates|LeadTypes/v1`
    (create), `DiscountApprovals/v1/GetAll|DecideDiscountApproval`, `Notifications/v1/GetAll|MarkNotificationAsRead|
    GetUnreadNotificationCount` (→ `{ count }`), `Tasks/v1/GetActivityTimeline|GetCalendar`, `Mails/v1/AcceptMail`.
    Client renames: `ModuleParameters`, `Departments`, `UserManagements`. `DiscountApprovalResult.From` (Mapster could
    not build that record: the list was a 500).
  - Account `CurrencyCode` (migration `AccountCurrencyAndWorkspaceCurrencyCodes`): a workspace currency's code
    (`AccountCurrency.ResolveAsync`: unknown → 400), clearable (`AccountClearableFields`), in history. Currency codes
    are unique per workspace (`TenantId, Code`); `CRMSeeder.seedCurrency` gives a workspace with none USD (corporate),
    EUR, GBP, SAR, AED, EGP. Client: `MYCRM_REQUEST_FIELDS` (crm-api.contract.ts) adds MyCRM's own request fields to
    the generated gateway contract (never edit `crm-api.contract.generated.ts` by hand).
  - Tests: `StandardRoutesPhase1Tests`; `account-currency.spec.ts`, `list-scope.spec.ts`, Settings spec rewritten.
- UI audit, phase 2 of 5 done: record panels, people, campaigns.
  - REST controllers over the existing handlers, one per module (`<Module>RestEndpoints.cs`, base
    `Shared/RestControllerBase`: runs the command's validator first → 400, `RestPageBody` for /page, `IdOrNull` for
    "" ids): `Notes`, `Attachments` (upload = base64 data: URL in fileUrl, ≤ 3 MB, `GetContent`), `RecordHistories`,
    `EmailMessages`, `Labels`, `LabelAssignments`, `TaskComments`, `ActivityContactAttendees`, `Campaigns` (reads
    carry member roll-ups), `CampaignMembers`, `Roles`; `Accounts|Contacts/v1/SetActive`, `Accounts/v1/lookup/getallbyids`,
    `Tasks/v1/GetActivityPage`. Meetings update is PUT (POST is the create); UserManagements update also PUT.
  - Users directory `POST Users/v1/all` (`Auth/UserDirectoryEndpoint`): the workspace's confirmed staff (no portal or
    integration users, locked-out ones only with `includeInactive`), by name. `CrmUsersService`, lookup-select
    `entity="Users"`, queue members and inbox assignees read it; GNavHR/Employees and the fake `UsersInfo`/`Currencies`
    lookup rows are gone.
  - Server-wide: `""` for a `Guid?` in a JSON body is null (`EmptyStringAsNullGuidConverter`; the screens send "" for
    every id a record lacks, e.g. Log a Call's activityId); a delete refused by a foreign key is a 409
    `RecordHasRelatedRecords` naming the related rows (`Program.StillLinkedMessage`), not a 500.
  - Opportunity list row menu: Clone fills New Opportunity from the deal (`cloneSource`); Edit opens the deal ?edit=1.
  - Convert Lead (and every contact / opportunity create from the UI): the generated gateway contract has no
    `firstName`/`lastName` on POST Contacts and no `name` on POST/PUT Opportunitys, so `MYCRM_REQUEST_FIELDS` adds them.
    Server side too: `CreateContact` takes an optional `FullName` split when the names are blank (`ContactNames.Resolve`;
    FirstName optional, LastName required); `OpportunityName.Of` names a deal from Name, else Description (the screens'
    name field), and an update with neither keeps the stored name. `OpportunityContactRoles/v1` REST (the converted
    contact becomes the deal's primary role). `scratchpad contract-gaps.js`-style check: no POST/PUT body lacks a
    required field now.
  - Dev auto sign-in has no token: `AuthService.profile` remembers the /api/auth/me user (`rememberSignedInUser`) and
    `currentUserId`/`currentUserName`/`isCurrentUser` fall back to it (Record Owner default, "my" notes).
  - Tests: `StandardRoutesPhase2Tests`, `LeadConversionContactTests`; `crm-users.service.spec` rewritten,
    `contact-create-names.spec`, user-display fallback specs.
- UI audit, phase 3 of 5 (sales), implemented and verified:
  - REST controllers: `Product/ProductRestEndpoints` (Products), `PriceBook/PriceBookRestEndpoints` (PriceBooks +
    PricebookEntries; entry rows are flat with productName/productCode/productFamily), `Catalog/CatalogRestEndpoints`
    (Catalogs, Categories, ProductCategories), `OpportunityProduct/OpportunityProductRestEndpoints`,
    `Quote/QuoteRestEndpoints` (Quotes incl. `SyncQuote`, QuoteLineItems), `Order/OrderRestEndpoints` (Orders,
    OrderLineItems), `Invoice/InvoiceRestEndpoints` (Invoices incl. `GenerateInvoice`, Payments incl. `RecordPayment`),
    `Contract/ContractRestEndpoints`. Edits: a field left out (null) keeps the stored value (read first by id), so the
    screens' partial PUTs don't wipe codes, Arabic descriptions or standard flags. `/all` bodies with
    `{ filters: { Key: { value } } }` bind through `RestFilterBody`; page filters are `{ value, conOp }` (eq 0, in 3).
  - Product Code unique per workspace: index `(TenantId, Code)` filtered on NOT NULL (migration
    `ProductCodeUniquePerWorkspace`, which also turns blank codes into NULL); the REST layer stores a blank code or SKU
    as none; a duplicate is 409 `ProductCodeAlreadyExistsException`.
  - Fix: `RecordPayment` always failed (409 DbUpdateConcurrencyException): the new payment, with its Id preset, was
    added only through the tracked invoice's collection, so EF updated a row that did not exist. It is now added to
    its DbSet explicitly.
  - Behaviour to know: an order created from a quote copies the quote's lines; an invoice with payments, an invoiced
    order, a quote with an order, an entry in use and a product in a price book all refuse deletion (409/400), so
    delete children first (payments → invoice → order → quote → deal → account → entry → product).
  - Removed the unused legacy `CRMService` class (`CRM.service.ts` keeps the `CrmProduct` type).
  - Verified: `tools/ui-audit/live-p3.ps1` 38/38 (product → entry → deal product (amount 250 → 375) → quote + line →
    SyncQuote → order (+ quote's line) → activate → invoice → second invoice refused → payment → Paid; catalogs;
    contracts; cleanup through the API). `audit-all.js` on the sales pages: 0 failing calls (only the deal page's Cases
    panel, phase 4). Tests: `StandardRoutesPhase3Tests` (4).
- UI audit, phase 4 of 5 (service), implemented and verified:
  - REST controllers: `Case/CaseRestEndpoints` (Cases, CaseArticles, CaseEscalations), `KnowledgeArticle/
    KnowledgeArticleRestEndpoints`, `Queue/QueueRestEndpoints` (Queues, QueueMembers, AssignmentRules). Rows are flat
    as the gRPC responses were: a case carries `accountDescription`/`accountCode`/`contactFirstName`/`contactLastName`
    (create and edit answer the case read back by id, so the names are there), a case article `articleTitle`, a rule
    `targetQueueName` (read from the queues when the save's answer lacks it), a queue `supportedObjects` as a list
    (stored lower case, comma-joined). A case edit without `ownerId` keeps the owner.
  - Case ↔ Queue (added after phase 4 at the user's request): `Case.QueueId` (nullable, FK Restrict, migration
    `CaseQueue`, auto-included). `CaseQueue.CheckAsync`: a case goes only into an existing, active queue whose
    Supported Objects include `case` (400 otherwise, saying why). Create takes `queueId` (`CreateCase.QueueId`); edit:
    absent keeps the queue, "" takes the case out, an id moves it (`UpdateCase.QueueId` string). Rows carry
    `queueId`/`queueName`; `/page` filters by `QueueId`. Deleting a queue cases still wait in is refused (400 "Cases
    still wait in this queue", like leads). Client: `CaseApiService.caseQueues()` (active queues taking cases),
    New Case → Queue picker, a Queue column on the cases list, Queue on the case page (shown, and editable in Edit;
    its own queue stays choosable). Verified: `live-p4.ps1` 25/25, `ui-case-queue.js` 14/14 (real UI: pick, list
    column, case page, Edit → None, back, reload, DB after each step).
  - Crawl fix: `audit-all.js` had `/crm/leads/cases`, which is not a route; cases are `/crm/leads/service` and
    `/crm/leads/service/cases/:id` (added, with an `AUDIT_IDS` file).
  - Verified: `tools/ui-audit/live-p4.ps1` 20/20 (queue with types → members → rule names its queue → account +
    contact → case with names → edit keeps owner → page filters (AccountId, Status ne Closed, Priority) → article draft
    → published → found by search and id → attached with its title → detached → escalation marks the case; cleanup);
    `live-p3.ps1` still 38/38; `scan-calls.js`: 1 MISSING left (the `Currencies` false positive); `audit-all.js` on
    the service pages, the case page and owned account/contact pages: 0 failing calls. Tests: `StandardRoutesPhase4Tests` (2).

- Sort direction (fixed 2026-12-01): `crm-api.contract.ts` `toPageRequest` now sends PrimeNG descending
  (`sortOrder` -1) as 1 and ascending as 0 (`CommonPropOrderValue.ASEC`), as `server-paging.ts` `toPageRequestBody`
  does. Before, every CrmApiClient list (Leads, Accounts, Contacts, Opportunities via `page()`) sorted the wrong way.
- UI audit, phase 5 of 5 (final crawl):
  - Run-time-built URLs: the 24 `DYNAMIC` call sites of `scan-calls.js` are resolved by hand in
    `tools/ui-audit/dynamic-calls.js` (74 concrete routes; `crm-get-all.ts` and `server-paging.ts` are checked at their
    callers by `scan-calls.js`). It found 9 routes that did not exist, now added: `Leads/v1/all` (meeting invite
    picker), `ActivityLeadAttendees/v1` POST, `/{id}` DELETE, `/all` (`ActivityLeadAttendee/ActivityLeadAttendeeRestEndpoints`),
    `Sectors/v1/lookup/all` (CrmApiClient.lookupAll), `Accounts|Contacts/v1/lookup/page` and
    `Contacts/v1/lookup/getallbyids` (crm-record-picker; page handlers, so visibility applies), and
    `Opportunitys/v1/ChangeOpportunityState` POST { id, stateId } (`Opportunity/OpportunityStateRestEndpoint`; the deal
    page's state change: the existing PUT takes { id, state }). `dynamic-calls.js`: 74/74 exist.
  - `live-p5.ps1` (16): those routes with the screens' bodies, and history: a deal's stage (old → new, by whom) and
    owner, an account's deactivation and a contact's status are in RecordHistories; the audit log (admin) has an
    account's create and updates, and refuses a manager (403). `CRM.AuditLog` is append-only: the
    `TR_AuditLog_AppendOnly` trigger (enabled) refused an UPDATE and a DELETE in MyCrmDev (row count unchanged), and
    the context refuses them too (`AuditCapture.GuardAppendOnly`).
  - Re-run alone on 5041: `live-p1..p5` 38/47/38/25/16 all pass, `ui-p2` 19/19, `ui-case-queue` 14/14. Run while the
    browser crawl was going, several reads hit 30 s SQL timeouts (LocalDB starved; no blocking, the same queries run in
    0 ms alone): run the crawl and the live scripts one at a time.
  - `blockers.ps1` fixed (sqlcmd refused `-W` with `-y`).
  - Crawl hardening: `audit-all.js` used to hang for hours (a page left on a native `confirm()`/`alert()` blocks every
    CDP call). Now every command times out after 20 s, native dialogs are dismissed and recorded, a failing page is
    recorded and the crawl moves on, and the report is written after every page. `ui-convert.js` waits for the
    `ConvLeadToOpport` response itself (the lead page shows "Converted" as a path stage, so waiting for that text let
    the script leave mid-request: 499 and a rolled-back conversion). Browser scripts use a profile folder per run
    (a previous Edge still holding the folder crashed the next run).
  - Final crawl (2026-12-02, `audit-all.js`, all 45 pages, as manager on owned records): 0 failing calls apart from
    the three admin-only settings pages (audit log, channels, custom fields: 403 with the page saying why, by design);
    the same pages crawled as admin: 0. It found and fixed three real bugs:
    - Users, Departments, Inbox, Meetings threw `Cannot read properties of undefined (reading 'items')`: they expected
      the old gateway's `{ data: { items } }`; MyCRM answers pages flat. `getMappedListData` (both copies) and those
      services read either shape.
    - Meeting room opened without `?room=` raised a native `alert()`: now an on-page notice (and one when the Jitsi
      script is missing).
    Re-crawl of the fixed pages: 0 failing calls, 0 console errors. Test data from all runs deleted (MyCrmDev clean).
  - Final verification: `npm run build` OK; Karma 1929/1929; `dotnet test CRM.sln` 410/410; `live-p1..p5` 164/164;
    `ui-p2` 19/19, `ui-convert` 14/14, `ui-case-queue` 14/14; `scan-calls.js` 1 MISSING (the known `Currencies`
    false positive); `dynamic-calls.js` 74/74.
  - Environment: after the laptop sleeps, the first API calls can take ~40 s while the paged-out process wakes; warm
    calls are 40-140 ms. Warm the API (a few requests) before timing anything.
  - Tests: `StandardRoutesPhase5Tests` (3).
- Theme "Royal Emerald & Gold" (2026-12-01): every colour comes from `ClientApp/src/assets/scss/_brand.scss`
  (`:root` custom properties `--brand-*`; imported last in `styles.scss`, after the PrimeNG and Bootstrap themes, and
  pointing PrimeNG's `--primary-color`, `--surface-*`, `--text-color*`, `--highlight-*`, `--focus-ring` and Bootstrap's
  `--bs-*` at the brand).
  - Roles: primary emerald `#0F766E` (hover `#115E59`, tints `#F0FDFA`/`#CCFBF1`); secondary indigo `#3730A3` for AI
    and tech accents (AI brief, Suggest reply, Summarize); gold `#C59B27` (text `#A16207`/`#B45309`, tint `#FEFCE8`) for
    VIP / high-value badges, AI card top borders and icons, and the sidebar's active indicator; sidebar `#0B172A` with
    `#F1F5F9` text, `#94A3B8` icons, `#1E293B` hover; ground `#F6F8FA`, surfaces white, borders `#E2E8F0`; text
    `#0F172A`/`#475569`; success `#15803D`, warning `#B45309`, danger `#B91C1C`. `--brand-primary-rgb` for translucent
    shades: `rgba(var(--brand-primary-rgb), 0.15)`.
  - The old palette (Salesforce-like blues, greys, reds) was remapped to the tokens by colour family in the PrimeNG
    light theme (`themeLight.scss`), the layout, every component stylesheet, inline template styles and TypeScript
    style strings (~4,300 values). Not remapped: `themeDark.scss` (`body.dark`, not used by default), Bootstrap's own
    sources, and colours that are data: label colours (`LABEL_PALETTE`, saved with a label) stay hex.
  - Sass cannot apply its colour functions to `var()`: `darken()`/`rgba($var)` calls were replaced by tokens, and
    `assets/scss/style.scss` `$primary`/`$secondary`/`$success` (Bootstrap mixes them at build time) are literal hex
    mirroring the tokens. Charts cannot resolve `var()` either: they read the tokens at run time through
    `pages/CRM/shared/brand-colors.ts` (`brandColor('primary')`, `brandChartPalette()`: Command Center, Dashboard,
    Analytics).
  - Shared accents in `styles.scss`: `.crm-badge-vip` (gold; Command Center's high-value deals), `.crm-ai-card`,
    `.crm-chip-tech`; the top bar is white with an emerald-to-gold line. Sidebar: `sidebar.component.scss`. The AI
    executive brief and the Conversations AI card/suggestion use the indigo + gold accent.
  - `tools/ui-audit/ui-screens.js [paths]`: screenshots (git-ignored `*.png`) and the computed landmark colours, for a
    visual check. The SNav logo is `assets/images/logo/full-logo.svg` (top bar, splash, PDFs); the tab icon is `src/favicon.svg`, its SN mark.
  - Cohesion pass (2026-12-02, after the user found the module tabs a rainbow). Rule: colour carries meaning, not
    module identity. A module is told by its icon and name.
    - Module sub-tabs (superseded on 2026-12-02 at the user's request, see "Presence pass" below): first unified to
      one neutral style; the rainbow stripe under the bar is gone for good.
    - Module icon tiles (`.page-icon` on list headers, `.sf-related-icon` on record pages): one global rule in
      `styles.scss` (emerald on its tint; `!important` because the per-module variants are in scoped styles).
    - Dashboard / Analytics KPI tiles and card icons: emerald for counts and pipeline, gold for the featured revenue
      (Closed Won) and the win-rate trophy, indigo for rates and cycle times (analytics), danger only for Past Close
      Date. Stage pills: Won success, Lost danger, Negotiate gold, Propose indigo, others emerald.
    - Home: stat tiles, quick actions and recent-record icons emerald, Opportunities in gold (the money figure).
    - Status pills keep their semantic colours (success / warning / danger), so they stay readable.
    - Remaining literal hex in the app: third-party logo colours (Google, Microsoft Teams, Facebook), the label palette
      (data), and pure white.
  - Presence pass (2026-12-02, user's request): stronger type, a distinct ground, curated per-tab tints.
    - Ground `--brand-ground` `#EEF1F5` (soft slate), so white cards, toolbars and tables stand out.
    - Typography tokens `--brand-weight-body` 500, `--brand-weight-strong` 600, `--brand-weight-heading` 700,
      `--brand-text-body` `#1E293B`. Global rules in `styles.scss`: body and PrimeNG components 500 in `#1E293B`; table
      headers and cells, labels and buttons 600; page, card and dialog headings 700 in `#0F172A`.
    - Module sub-tabs: each tab has a tone (`stageMeta[stage].tone` in `leads.component.ts`, `data-tone` on the tab)
      naming a tint set in `_brand.scss` (`--tab-<tone>-bg/-border/-text`): Leads emerald, Contacts sapphire,
      Accounts indigo, Opportunities gold, Sales Management amber, Products teal, Price Books / Contracts / Queues slate,
      Calendar violet, Analytics cobalt, Campaigns sand. Labels 600. The open tab: a deeper fill of its own tone
      (`color-mix`), its accent as the border, a soft shadow, label 700, and a 3px gold line along its foot.
      Changing a tab's colour is a token edit in `_brand.scss`; adding a module is a tone in `stageMeta`.
