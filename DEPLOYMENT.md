# Deploying MyCRM

One public origin, behind a TLS-terminating reverse proxy:

| Path | Served by |
| --- | --- |
| `/` | The Angular SPA: static files built from `ClientApp` |
| `/api/` | The CRM API (`Services/CRM`, ASP.NET Core 8): REST, sign-in, webhooks |
| `/hubs/crm` | SignalR real-time hints (WebSockets) |
| `/health`, `/health/ready` | Liveness and readiness probes |

`deploy/nginx.conf` is a ready template for that layout. The API needs SQL Server; one database holds both schemas
(`auth`: users, refresh tokens, webhook endpoints; `CRM`: everything else, including the data protection key ring).

## 1. Build

```powershell
# API (framework-dependent; needs the ASP.NET Core 8 runtime on the server)
git submodule update --init          # gnav-proto: the API compiles its .proto files
dotnet publish Services/CRM/CRM.csproj -c Release -o out/api

# SPA (production build: API base "/api", same origin)
cd ClientApp
npm ci
npm run build                        # → ClientApp/dist/snav-crm, copy its contents to /var/www/mycrm
```

## 2. Configure

Settings come from `appsettings.json`, then `appsettings.Production.json` (a template with safe defaults and JSON
logs, no secrets), then **environment variables**, which win. An environment variable is the setting's path with
`__` between parts (`Authentication:SigningKey` → `Authentication__SigningKey`; array items `Cors__AllowedOrigins__0`).
Keep secrets in the environment or a secret store (Key Vault, Kubernetes secrets, …), never in a committed file.

### Required

| Variable | What |
| --- | --- |
| `ASPNETCORE_ENVIRONMENT` | `Production`. Development-only features (dev users, `/api/dev/token`, auto sign-in) are off in any other environment. |
| `ASPNETCORE_URLS` | Where Kestrel listens, e.g. `http://127.0.0.1:8080` (the nginx upstream). |
| `ServiceDbOptions__ConnectionString` | SQL Server connection string (the app's "connection string"; there is no `ConnectionStrings` section). The login needs DDL rights if startup applies migrations (section 3). Example: `Server=sql01;Database=MyCrm;User Id=mycrm;Password=…;Encrypt=True;TrustServerCertificate=False`. |
| `Authentication__SigningKey` | The **RSA private key (PEM)** that signs access tokens (RS256). Startup fails without it outside Development. Generate: `openssl genrsa -out jwt-signing.pem 2048`. Multi-line PEM is fine where the platform supports it (Kubernetes, compose `\|`, `export Authentication__SigningKey="$(cat jwt-signing.pem)"`); for one-line env files replace the line breaks with spaces. Rotating it signs everyone out. |
| `Cors__AllowedOrigins__0` (…`__1`) | Exact origins of the web client (e.g. `https://crm.example.com`); `*` is refused. Same-origin requests through the proxy do not need it, but set it to the public origin anyway. |
| `Frontend__BaseUrl` | The client's public URL (`https://crm.example.com`), used in links of account e-mails (confirm e-mail, reset password, portal invitation). Unset: no links. |

### Strongly recommended

| Variable | What |
| --- | --- |
| `DataProtection__CertificatePath` | A PFX whose certificate encrypts the data protection key ring stored in `CRM.DataProtectionKeys` (channel credentials, webhook secrets and Identity tokens depend on it). Without it the keys are stored unencrypted (a startup warning). |
| `DataProtection__CertificatePassword` | That PFX's password. |
| `DataProtection__ApplicationName` | Default `MyCRM`. Every instance must use the same value (and the same database) to read each other's protected values. |

### Optional

| Variable(s) | What |
| --- | --- |
| `ForwardedHeaders__KnownProxies__0`, `ForwardedHeaders__KnownNetworks__0` | Proxies trusted for `X-Forwarded-For` / `-Proto` (IPs; CIDR like `10.0.0.0/8`). Loopback is trusted by default (nginx on the same host). Needed when the proxy is on another host, or per-IP rate limits count the proxy instead of clients. |
| `Authentication__AccessTokenMinutes` (15), `__RefreshTokenDays` (14), `__SessionMaxDays` (30), `__AuthRequestsPerMinute` (10), `__Issuer`, `__Audience` | Token lifetimes, per-IP limit of `/api/auth/*`. `Authentication__RefreshCookieSecure` must stay `true` (startup refuses `false` outside Development). |
| `Signup__Enabled` (true), `Signup__PerHourPerIp` (5), `Signup__Plan` (trial) | Self-signup of new workspaces (`POST /api/auth/signup`). The first workspace is created this way. |
| `AccountRecovery__ForgotPasswordPerHourPerIp` (5), `AccountRecovery__ResetTokenMinutes` (60) | Password reset. |
| `Tenancy__CacheSeconds` (30) | How long the tenant registry caches a tenant. |
| `Webhooks__ToleranceSeconds` (300), `__MaxBodyBytes` (262144), `__PerMinutePerEndpoint` (600) | Incoming webhooks (signature replay window, size cap, rate limit). |
| `WhatsApp__AppSecret`, `WhatsApp__VerifyToken` | The Meta app serving WhatsApp Cloud API. Without both, `/api/webhooks/whatsapp` answers 404. Also `WhatsApp__GraphBaseUrl` (graph.facebook.com), `__ApiVersion` (v21.0), `__TimeoutSeconds` (15). Register the callback `https://crm.example.com/api/webhooks/whatsapp` in the Meta app. |
| `Instagram__AppSecret`, `Instagram__VerifyToken` | The Meta app for Instagram messaging; each falls back to the WhatsApp value (one Meta app for both). Also `Instagram__GraphBaseUrl` (graph.instagram.com), `__ApiVersion`, `__TimeoutSeconds`. Callback: `/api/webhooks/instagram`. |
| `LinkedIn__ClientSecret` | The LinkedIn app's client secret: enables `X-LI-Signature` deliveries and LinkedIn's GET challenge on `linkedin` webhook endpoints (otherwise they accept MyCRM's own HMAC signature only). Also `LinkedIn__ApiBaseUrl` (api.linkedin.com), `__ApiVersion` (202411), `__TimeoutSeconds` (15). |
| E-mail (SMTP) | There is no global SMTP setting. Each **Email channel** stores its own outgoing SMTP server (host, port 587 + STARTTLS, user, password, sender name), encrypted, in `/crm/settings/channels`; inbound mail arrives on the channel's `email` webhook endpoint from the mail service's inbound-parse hook. Account e-mails (confirm e-mail, password reset, invitations) are **not sent yet**: they are written to the log (`LoggingAccountEmailSender`). |
| `Ai__*` | AI assist (section 2a). Off by default. |
| `Audit__ExportMaxRows` (50000), `CustomFields__MaxActivePerEntity` (50) | Limits. |
| `Serilog__MinimumLevel__Default`, `Serilog__MinimumLevel__Override__<Namespace>` | Logging. Production logs are compact JSON on stdout (`appsettings.Production.json`), one event per line, with `CorrelationId`. |

### 2a. AI assist (optional)

Conversation **summarize** and **suggest-reply** (`POST /api/{tenant}/CRM/Conversations/v1/{id}/ai/summarize` and
`…/ai/suggest-reply`) and the Command Center's **executive brief** (`POST /api/{tenant}/CRM/ExecutiveSummary/v1/ai/brief`,
managers and admins; only aggregated figures by channel and status are sent, no names) call a chat model. Off by default: without a provider they answer `503 AiNotConfigured` and nothing
leaves the server.

| Variable | What |
| --- | --- |
| `Ai__Provider` | `None` (default), `OpenAI` (or any OpenAI-compatible server) or `AzureOpenAI`. Any other value stops startup. |
| `Ai__ApiKey` | **Secret.** The provider key (OpenAI: sent as `Authorization: Bearer`; Azure: the `api-key` header). Without it the provider runs as `None` (a startup warning). |
| `Ai__Endpoint` | OpenAI-compatible: the API base including `/v1` (default `https://api.openai.com/v1`; requests go to `{Endpoint}/chat/completions`). Azure: the resource URL `https://<name>.openai.azure.com` (required). |
| `Ai__Model` | OpenAI: the model (default `gpt-4o-mini`). Azure: the **deployment name**. |
| `Ai__ApiVersion` | Azure only: the `api-version` (default `2024-06-01`). |
| `Ai__MaxTokens` (600), `Ai__TimeoutSeconds` (20) | Answer size; the whole call's time-out (then `504 AiTimeout`). |
| `Ai__RequestsPerMinutePerUser` (30) | Per user and workspace; more is `429`. |

What is sent: the conversation's last 20 messages (each cut to 1,000 characters, at most 8,000 in all), the channel,
the customer's display name and the linked contact / lead / opportunity by name, company or title, stage, amount and
close date, only those the requesting user may see. Never the customer's handle, e-mail address or phone number.
Prompts, messages and answers are not written to the audit log or the application log (only the conversation id and
the outcome); the key is redacted from HTTP client logs. Make sure the provider's data-processing terms suit your
customers' data before turning it on.

### Must stay empty

`DevAuth__AutoSignInUser` — dev auto sign-in. Set outside Development, the app **refuses to start**
("dev auto sign-in is Development-only").

## 3. Database migrations

Startup applies pending migrations of both contexts (`AuthDbContext`, then `ApplicationDbContext`) and seeds
reference data, so a normal deploy is: stop the old instance, start the new one. With several instances, start one
first and let it finish before the others.

To run migrations yourself instead (a DBA, or a login without DDL rights for the app), generate idempotent scripts
from the release's source and run them before starting the new version:

```powershell
$env:ServiceDbOptions__ConnectionString = "<connection string>"
dotnet tool install --global dotnet-ef --version 8.*
dotnet ef migrations script --idempotent --project Services/CRM/CRM.csproj --startup-project Services/CRM/CRM.csproj --context AuthDbContext -o auth.sql
dotnet ef migrations script --idempotent --project Services/CRM/CRM.csproj --startup-project Services/CRM/CRM.csproj --context ApplicationDbContext -o crm.sql
sqlcmd -S <server> -d <database> -i auth.sql
sqlcmd -S <server> -d <database> -i crm.sql
```

`/health/ready` reports `migrations: Unhealthy` while either context has a migration the database lacks.

## 4. Reverse proxy

Start from `deploy/nginx.conf` (include it in `http { }`; replace `crm.example.com`, the certificate paths and the
SPA root `/var/www/mycrm`):

- `/` serves the SPA with an `index.html` fallback for client routes; `index.html` is never cached, hashed bundles
  are cached for a year.
- `/api/` proxies to the API with `X-Forwarded-For` / `X-Forwarded-Proto` / `Host`.
- `/hubs/crm` proxies WebSockets: `Upgrade` and `Connection` headers, HTTP/1.1, no buffering, 1-hour timeouts.
- `/health` and `/health/ready` are proxied (restrict `ready` to your monitoring network if you like).
- `/hangfire` and `/swagger` are not exposed.
- TLS 1.2/1.3 and HSTS at the proxy. The API adds `X-Content-Type-Options: nosniff`, `X-Frame-Options: DENY` and
  `Referrer-Policy: no-referrer` to its own responses; the template adds them to the SPA's.
- `client_max_body_size 10m` (attachments are sent as base64 JSON).

Another proxy (IIS/ARR, Traefik, a cloud load balancer) needs the same: WebSockets on `/hubs/crm` with a long idle
timeout, forwarded client IP and scheme, and `ForwardedHeaders__KnownProxies`/`KnownNetworks` when it is not on the
same host. gRPC services are for internal callers; do not route them publicly.

## 5. Health checks

| Endpoint | Answers |
| --- | --- |
| `GET /health` | Liveness: 200 while the process serves requests (no dependency checked). |
| `GET /health/ready` | Readiness: 200 when the database answers, no migration is pending and the data protection key ring protects and unprotects a value; otherwise 503. |

Both are anonymous, rate limited (120 per minute per client IP) and return JSON without secrets:

```json
{ "status": "Healthy", "totalDurationMs": 18.4,
  "checks": [ { "name": "database", "status": "Healthy", "durationMs": 9.1, "description": "The database answers." },
              { "name": "migrations", "status": "Healthy", "durationMs": 7.9, "description": "No pending migrations." },
              { "name": "dataProtection", "status": "Healthy", "durationMs": 1.2, "description": "The key ring protects and unprotects." } ] }
```

A failing check says only "The check failed; see the server log."; the reason is in the log.

## 6. Checklist

1. SQL Server database and login; `ServiceDbOptions__ConnectionString`.
2. `Authentication__SigningKey` (RSA PEM), `DataProtection__CertificatePath` + password.
3. `ASPNETCORE_ENVIRONMENT=Production`, `ASPNETCORE_URLS`, `Cors__AllowedOrigins__0`, `Frontend__BaseUrl`; `DevAuth__AutoSignInUser` unset.
4. Channel app secrets as needed (`WhatsApp__*`, `Instagram__*`, `LinkedIn__*`); AI assist if wanted (`Ai__*`).
5. Publish the API, build the SPA, deploy `deploy/nginx.conf`.
6. Start the API (migrations run), check `GET /health/ready` → 200, open the site and sign up the first workspace.
