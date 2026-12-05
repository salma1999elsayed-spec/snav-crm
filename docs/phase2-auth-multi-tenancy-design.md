# Phase 2 design: authentication and multi-tenancy

Status: reviewed; initial decisions recorded in section 5 (2026-11-27). Nothing in this document is implemented yet.

Scope: who the caller is (authentication), which tenant a request works for (tenancy), what a caller may see
(authorization and record visibility), and how tenants are created. Companion to `docs/platform-design.md`.

---

## 1. Current state

### 1.1 Authentication

- `Platform/Web/AuthenticationExtensions.cs` registers JWT bearer with `Authentication:Authority` / `Audience` from
  configuration. Development points at a Keycloak realm (`http://localhost:8080/realms/mycrm-dev`) that is not part of
  the project and is not running, so no token can be validated.
- `Program.cs` calls `UseAuthentication()` / `UseAuthorization()`, but there is no `[Authorize]`, no fallback policy
  and no `[AllowAnonymous]` anywhere. **Every REST and gRPC endpoint is reachable anonymously.** A request with a bad
  token is not rejected either: with nothing requiring authorization, it simply runs as anonymous.
- Roles are read from the token (`GetCurrentUserRoles`) but nothing checks them.

### 1.2 Current user

- `CurrentTenantAndUserProvider.GetCurrentUserId()` returns the JWT `sub` claim, or null when anonymous.
- Callers substitute `"0"` (`GetCurrentUserId() ?? "0"`), and `AppDbContextBase` stamps `CreatedBy = "0"`
  (`SystemUser`) when there is no user. So "no user" and "system" are the same value, and anonymous writes look like
  system writes.
- `UserManagement` is a CRM-side user profile keyed by the identity provider's id (`UserId`, `ManagerUserId`,
  `DepartmentId`, `RoleId`). It holds no credentials. The dev seed creates two of them
  (`0d5e7a01-0000-4000-8000-000000000001` manager, `…02` rep).

### 1.3 Tenant

- `CurrentTenantAndUserProvider.GetCurrentTenantId()`: ambient `ITenantScope` (seeding and jobs), then the
  `{__tenant__}` route segment (REST), then the `X-Tenant-Id` header (gRPC).
- `ConfigTenantRegistry` reads the `Tenants` configuration array. `RequireTenantFilter` / `RequireTenantInterceptor`
  reject a missing or unknown tenant with 400 / `InvalidArgument`.
- `AppDbContextBase` applies a global `TenantId` query filter and stamps `TenantId` on insert, refusing an insert for
  another tenant. Isolation inside the database is in place.
- **Gap:** nothing ties the tenant to the caller. Anyone can call any configured tenant by changing the URL. (Already
  noted in `CLAUDE.md`: the URL tenant must match the JWT tenant claim, else 403.)
- Startup seeds every configured tenant in a loop (`UseCustomMigrationsWithSeederForAllTenant`). That works for a
  handful of config tenants, but not for self-signup.

### 1.4 Exception mapping

- `Program.cs` `UseExceptionHandler` maps Conflict → 409, Validation, BadRequest and App → 400, NotFound → 404, and
  everything else → 500. **`CustomForbiddenException` is not mapped, so it is answered with 500.** There is no
  401/Unauthenticated exception type.
- `GrpcExceptionInterceptor` already turns a 403 into `PermissionDenied`, so fixing the REST mapping fixes gRPC too.
- In Development the full `exception.ToString()` is added to the ProblemDetails. That's fine locally; keep it off
  elsewhere.

### 1.5 Record visibility (ownership filtering)

Each page handler implements "the user's own records" itself, based on `CreatedBy` (there is no owner field), and the
handlers disagree:

| Handler | Rule | Anonymous caller sees |
|---|---|---|
| `GetPageAccounts`, `GetPageContacts` | `CreatedBy == userId` or `ErpId != null` | nothing (0) |
| `GetPageLead` | filter applied only when there is a user; rows with `CreatedBy` null or the empty GUID are always visible | **everything** (153) |
| `GetPageOpportunitys` | own, department's (if manager), reports' | **the manager's records** (20 of 40): with no user, "reports of null" matches every user without a manager |
| `GetSummary` (dashboard) | `TeamAsync`: own, department, reports | nothing (0) |

Problems: the rule is duplicated in many handlers; anonymous access leaks data in two of them; it is
based on `CreatedBy`, so records cannot be reassigned; `Department.ManagerUserId` is a Guid while user ids are strings.

### 1.6 List views

`CreateListView` stores `OwnerId = GetCurrentUserId() ?? "0"`, while `UpdateListView` / `DeleteListView` compare the
owner with `GetCurrentUserId()` (null). Without a user, a view can be created but never changed or deleted, and the
refusal (`CustomForbiddenException`) comes back as 500.

### 1.7 Fixed-ID seeding (from `CLAUDE.md`)

`CRMSeeder.seedOpportunityState()`, `OpportunityState/ApprovalStates.cs` and `SeedModuleParameter()` insert rows
with fixed ids, while `Id` is unique across the whole database. Only the first tenant can have them, which is why
local development runs with one tenant. `Opportunity.OpportunityStateId` defaults to the fixed "Open" id. This blocks
self-signup (a new tenant must be seeded).

---

## 2. Target design

### 2.1 Identity and tokens

- **ASP.NET Core Identity**, in-process, in its own `auth` schema in the same database (separate `IdentityDbContext`,
  its own migrations). This replaces the Keycloak settings.
- **Token endpoint** issues JWT access tokens (about 15 min) plus rotating refresh tokens (stored hashed, revocable).
  Endpoints: `POST /api/auth/login`, `/refresh`, `/logout`; password reset and email confirmation later.
- **Signing:** asymmetric (RSA/ECDSA) with a key id, so keys can rotate. The key comes from user-secrets locally and
  from a secret store elsewhere, never from appsettings.
- **Claims:** `sub` (user id), `tid` (tenant id), `utype` (user type), `role` (one or more), `email`. Permission
  checks read roles server-side (or a permission version claim) instead of putting all permissions in the token.
- `UserManagement` stays as the CRM profile (manager, department, role) and links to the Identity user by `UserId`
  (= `sub`).

### 2.2 User types

| Type | Who | Signs in with | Reaches |
|---|---|---|---|
| `InternalStaff` | the tenant's CRM users | email + password, then JWT | the CRM API (`api/{tenant}/CRM/...`), subject to roles and record visibility |
| `PortalCustomer` | a customer's contact (linked to a `Contact` / `Account`) | email + password, then JWT | only portal endpoints (`api/{tenant}/portal/...`), limited to their own account's records |
| `SystemIntegration` | another system | client credentials, then JWT with scopes; or an API key (2.4) | only the endpoints its scopes allow |

The type is a column on the Identity user (`UserType`) and a claim. Authorization policies check it, so a portal
token can never call staff endpoints even when its roles look similar.

### 2.3 Authorization defaults

- **Fallback policy: authenticated `InternalStaff`.** An endpoint without attributes is staff-only.
- Explicit `[AllowAnonymous]` only for: login/refresh/signup, health, Swagger (Development), public web forms and
  webhooks (2.4). These carry their own checks.
- Named policies: `Staff`, `Portal`, `Integration:{scope}`, and role-based policies such as `CRM.Admin`.
- An unauthenticated call gets 401, an authenticated call that isn't allowed gets 403 (REST and gRPC).

### 2.4 Tenant resolution

One scoped `TenantContext { TenantId, Source }` is resolved once per request, and everything else
(`ICurrentTenantAndUserProvider`, the EF filter) reads it.

| Channel | Source of truth | Rule |
|---|---|---|
| Staff / portal / integration JWT (REST) | `tid` claim | `{__tenant__}` in the URL must equal `tid`, else **403** `TenantMismatch` |
| JWT (gRPC) | `tid` claim | `X-Tenant-Id` must equal `tid`, else `PermissionDenied` |
| API key (web-to-lead forms, public API) | the key's tenant | key sent in `X-Api-Key` and stored as prefix + SHA-256 hash, with scopes, allowed origins (web forms) and rate limits; the URL tenant must match the key's tenant, else 403 |
| Webhooks | the registered endpoint | route `/api/webhooks/{provider}/{endpointId}`: verify the signature (per-endpoint HMAC secret, timestamp tolerance against replays) **before** reading anything, then take the tenant from the endpoint registration (or a verified payload id mapped to a tenant); unverified gets 401 with no lookup |
| Seeding, jobs | `ITenantScope` (exists today) | unchanged |

Also:
- The tenant must exist and be `Active`. Suspended or pending gets 403 with a reason.
- After this change the `X-Tenant-Id` header stops being accepted for REST.

### 2.5 Tenants table and self-signup

- A `platform.Tenant` table: `Id` (Guid), `Name`, `Slug`, `Status` (`PendingVerification` / `Active` /
  `Suspended`), `Plan`, `CreatedAt`. It is not tenant-filtered.
- `ITenantRegistry` becomes database-backed with a short in-memory cache, invalidated on change. The `Tenants`
  configuration section remains only as a development seed.
- **Self-signup** (`POST /api/auth/signup`):
  1. Create the tenant (`PendingVerification`) and its owner user (`InternalStaff`, role `CRM.Admin`) in one
     transaction.
  2. Run the tenant seeder for **that tenant only**.
  3. Activate the tenant on email confirmation.
  4. Add rate limiting, and later a captcha.
- **Prerequisite:** fix fixed-ID seeding first (seeded rows get their own ids per tenant and are found by name/code;
  `Opportunity` gets its default state from the tenant's own "Open" state in the create handler).
- Startup no longer seeds every tenant in a loop. Seeding happens when a tenant is created, plus an idempotent
  "ensure reference data" job for upgrades.

### 2.6 Record ownership and visibility

- Add an explicit `OwnerId` to the main records (Account, Contact, Lead, Opportunity, Case), backfilled from
  `CreatedBy`. `CreatedBy` remains audit-only.
- One `IRecordVisibility` service computes the visible owner set once per request:
  - the user;
  - the department, if they manage one;
  - their reports;
  - everyone, for `CRM.Admin`.

  It is applied by a single `query.VisibleTo(visibility)` extension used by every list, page and summary handler.
- **No user means no rows**, never "everything". Background jobs use an explicit system scope.
- Sharing rules (teams, record shares) come later on top of the same service.

### 2.7 Exceptions

- Map `CustomForbiddenException` to 403. Add `UnauthorizedException` → 401.
- ProblemDetails titles: `TenantRequired` (400), `TenantMismatch` / `TenantInactive` / `Forbidden` (403),
  `Unauthenticated` (401). The gRPC interceptor maps 401 → `Unauthenticated` and 403 → `PermissionDenied`.

### 2.8 Ownership defaults

- `"0"` stays only as the system user for seeding and jobs. Request paths require a real user, so list views always
  get a real owner.
- Existing list views owned by `"0"` exist only in dev data; they are deleted (or given to the dev manager) by the
  migration batch.

---

## 3. Local development

The aim is to test real authentication and tenancy locally without making everyday work slower.

- **Seeded dev identities** (Development only, idempotent, fake data):
  - `manager@example.com` / `rep@example.com`, the existing `UserManagement` ids under tenant `4b129e86-…`;
  - one portal user linked to a dev contact;
  - one integration client.

  Passwords come from user-secrets, with a documented default in `CLAUDE.md`.
- **Dev token endpoint:** `POST /api/dev/token { "user": "manager" }`. It is registered only when
  `IsDevelopment()`, startup fails if it is enabled in any other environment, and it serves scripts, Postman and
  quick tests.
- **Optional dev auto sign-in** (`DevAuth:AutoSignInUser`, off by default, Development only, startup fails
  otherwise): when a request has no `Authorization` header, it runs as that seeded user. This keeps the current
  frontend usable until it has a login screen. A request *with* a token is always validated normally, so the
  real path stays testable. It is removed once the frontend logs in.
- **Swagger:** a Bearer security definition and an "Authorize" button.
- **Postman:** the environment gets a pre-request script that calls the dev token endpoint.
- **Integration tests** (`WebApplicationFactory`) for the matrix:
  - anonymous → 401;
  - wrong tenant → 403;
  - portal token on a staff endpoint → 403;
  - an invalid API key or bad webhook signature → 401;
  - own records vs someone else's.
- A second dev tenant is added once fixed-ID seeding is fixed, so cross-tenant checks are tested locally.

---

## 4. Implementation batches

Each batch is small, builds, is tested against the running API and is committed separately. Batches marked
**behaviour change** need explicit approval before they start.

| # | Batch | Notes |
|---|---|---|
| 1 | Exception mapping: `CustomForbiddenException` → 403, new `UnauthorizedException` → 401 | no auth change |
| 2 | Identity schema and migration (`auth`), `UserType`, token endpoints, dev identities, dev token endpoint, Swagger bearer | nothing enforced yet |
| 3 | Tenant claim check: an authenticated request whose URL or header tenant ≠ `tid` → 403 | anonymous unchanged until batch 5 |
| 4 | Optional dev auto sign-in | Development only |
| 5 | **Behaviour change:** fallback policy (staff), `[AllowAnonymous]` list, 401/403 tests | frontend needs a token, or batch 4 on |
| 6 | **Behaviour change:** `OwnerId` + backfill migration, `IRecordVisibility`, replace per-handler rules (Accounts, Contacts, Leads, Opportunities, Dashboard) | fixes the anonymous leaks |
| 7 | List view ownership: real owner only, clean up `"0"` views | needs batch 5 |
| 8 | **Behaviour change:** fixed-ID seeding: per-tenant ids, lookups by name, Opportunity default state from the tenant | unblocks multiple tenants |
| 9 | `Tenant` table, database registry with cache, config tenants as dev seed, second dev tenant | needs batch 8 |
| 10 | Self-signup and per-tenant seeding on creation; stop the startup loop | needs batches 2, 8, 9 |
| 11 | API keys: storage, `X-Api-Key` handler, scopes, rate limits, web-to-lead form endpoint | |
| 12 | Webhooks: endpoint registration, signature verification, tenant lookup | |
| 13 | Portal: `PortalCustomer` policy and endpoints scoped to the contact's account | |

---

## 5. Decisions (2026-11-27)

1. **Identity:** in-process, in the same app and database under an `auth` schema (ASP.NET Core Identity + JWT), as
   in 2.1. No separate auth service for now.
2. **Tenants per user:** one tenant per user, and the token carries a single `tid` claim. Data and token shape
   should leave room for memberships in several workspaces later (a tenant switch that issues a new token), without
   building it now.
3. **Tenant in the URL:** keep the tenant GUID in `{__tenant__}` for now, for compatibility with the existing routes
   and dev configuration. A slug can be added later as an alias.
4. **Portal:** `PortalCustomer` gets its own route prefix (`api/{tenant}/portal/...`) and its own policy, separate
   from `InternalStaff` and `SystemIntegration`.
5. **Local development:** seeded dev users, a dev-only token helper and an optional dev-only auto sign-in (section 3,
   batch 4) until the Angular login UI exists. All three are Development-only and refuse to start elsewhere.
6. **Tokens:** short-lived JWT access tokens, with rotating refresh tokens stored server-side (hashed). A refresh
   token is revoked when it is rotated and on logout.
