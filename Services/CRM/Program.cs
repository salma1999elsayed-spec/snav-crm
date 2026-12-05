using BuildingBlocks.Behaviors;
using BuildingBlocks.Exceptions;
using BuildingBlocks.Mapster;
using BuildingBlocks.Tenancy;
using BuildingBlocks.Web;
using CRM.Auth;
using CRM.Data;
using CRM.Shared;
using FluentValidation;
using Grpc.Core;
using Hangfire;
using Hangfire.MemoryStorage;
using MediatR;
using Microsoft.AspNetCore.Diagnostics;
using Microsoft.AspNetCore.WebUtilities;
using Microsoft.EntityFrameworkCore;
using GNavCRM.Data;
using Serilog;

var builder = WebApplication.CreateBuilder(args);
var env = builder.Environment;
builder.AddCustomSerilog(env);

// ---- Persistence, mapping, MVC ----
builder.Services.AddHttpContextAccessor();
builder.Services.AddCustomDbContext<ApplicationDbContext>();
// Data protection keys (channel credentials, webhook secrets, Identity tokens) in CRM.DataProtectionKeys, so they survive
// restarts and redeploys; encrypted with DataProtection:CertificatePath when set.
builder.Services.AddCrmDataProtection(builder.Configuration);
builder.Services.AddCustomMapster(typeof(Program).Assembly);

// ---- Tenancy: tenants come from the platform.Tenant table (cached for Tenancy:CacheSeconds). A request for an
// unknown tenant gets 400, for an inactive one 403 TenantInactive. In Development the "Tenants" section seeds the table. ----
builder.Services.AddTenancy(builder.Configuration);
builder.Services.AddMemoryCache();
builder.Services.AddOptions<CRM.Tenants.TenancyOptions>().Bind(builder.Configuration.GetSection(CRM.Tenants.TenancyOptions.SectionName))
    .Validate(o => o.CacheSeconds is >= 0 and <= 3600, "Tenancy:CacheSeconds must be between 0 and 3600.").ValidateOnStart();
builder.Services.AddSingleton<BuildingBlocks.Tenancy.ITenantRegistry, CRM.Tenants.DatabaseTenantRegistry>();
builder.Services.AddScoped<CRM.Tenants.TenantDirectory>();
builder.Services.AddScoped<BuildingBlocks.Tenancy.ITenantCatalogInitializer, CRM.Tenants.DevTenantSeeder>();
// Seeding one tenant at a time: on creation and activation, at startup only for the Development seed tenants, and daily
// for every active tenant (ensure reference data).
builder.Services.AddTenantProvisioning();
builder.Services.AddSingleton<BuildingBlocks.Tenancy.IStartupSeedTenants, CRM.Tenants.DevStartupSeedTenants>();
builder.Services.AddTransient<CRM.Tenants.TenantReferenceDataJob>();
builder.Services.AddControllers(options => options.Filters.AddService<RequireTenantFilter>());
// Protobuf messages in REST bodies (a list's grpcReq with its filters and orders) read and written with protobuf's JSON mapping.
builder.Services.AddProtobufJson();
// A page request may also come flat ({ pageIndex, pageSize, filters, ... }) instead of under grpcReq.
builder.Services.AddFlatPageRequests();
// "" for an optional id (Guid?) in a JSON body is none, as the screens send it for every id a record does not have.
builder.Services.Configure<Microsoft.AspNetCore.Mvc.JsonOptions>(options =>
    options.JsonSerializerOptions.Converters.Add(new CRM.Shared.EmptyStringAsNullGuidConverter()));
builder.Services.AddProblemDetails();

// ---- Authentication: tokens this service issues itself (issuer, audience, lifetime, signing key from the
// "Authentication" section), and ASP.NET Core Identity in the "auth" schema. Every endpoint requires a signed-in
// InternalStaff user unless marked AllowAnonymous (401 without a valid token, 403 for another user type). ----
builder.Services.AddCustomJwtAuthentication(builder.Configuration);
builder.Services.AddCrmIdentity();
builder.Services.AddCrmAuthorization();
// X-Api-Key: per-tenant keys with scopes, allowed origins and per-key rate limits (web-to-lead, later the public API).
CRM.Auth.ApiKeys.ApiKeyAuthentication.AddCrmApiKeys(builder.Services);
// Webhooks: per-tenant endpoints with an HMAC signing secret; /api/webhooks/{provider}/{endpointId} checks the signature first.
CRM.Webhooks.WebhookReceiver.AddCrmWebhooks(builder.Services, builder.Configuration);
// Customer portal (api/{tenant}/portal/v1/...): PortalCustomer tokens, limited to their contact's account.
builder.Services.AddScoped<CRM.Portal.PortalAccess>();
// POST /api/auth/login, /refresh, /logout: password sign-in with rotating refresh tokens (auth.RefreshTokens), rate limited.
builder.Services.AddCrmSignIn(builder.Configuration);
// POST /api/auth/signup and /confirm-email: self-signup of a workspace (tenant + CRM.Admin owner), activated on e-mail confirmation.
builder.Services.AddCrmSignup(builder.Configuration);
// POST /api/auth/forgot-password, /reset-password, /accept-invite (portal invitations): setting a password by e-mailed token.
builder.Services.AddCrmAccountRecovery(builder.Configuration);
builder.Services.AddScoped<ICurrentTenantAndUserProvider, CurrentTenantAndUserProvider>();
// Audit log (CRM.AuditLog, append-only): record changes captured on save, sign-in events written by IAuditWriter.
CRM.Audit.AuditServiceCollectionExtensions.AddCrmAudit(builder.Services);
// Custom fields (CRM.CustomFieldDefinition): admins define fields for Lead, Contact, Account and Opportunity.
CRM.CustomFields.CustomFieldServiceCollectionExtensions.AddCrmCustomFields(builder.Services);
CRM.Conversations.ConversationServiceCollectionExtensions.AddCrmConversations(builder.Services);
CRM.Realtime.CrmRealtimeExtensions.AddCrmRealtime(builder.Services);
// Whose records the signed-in user sees (own, reports', managed department's; all for CRM.Admin), for every list.
builder.Services.AddScoped<IRecordVisibility, RecordVisibility>();
// The executive summary's short-lived cache (B4); ApplicationDbContext invalidates a tenant's entries on relevant saves.
builder.Services.AddSingleton<CRM.ExecutiveSummary.IExecutiveSummaryCache, CRM.ExecutiveSummary.ExecutiveSummaryCache>();
// AI assist (Ai:Provider None | OpenAI | AzureOpenAI; None = 503 AiNotConfigured): conversation summarize / suggest-reply.
CRM.Ai.AiServiceCollectionExtensions.AddCrmAi(builder.Services);
// Workflow automation (WF1): rules on LeadCreated / InboundMessageReceived, run after the change is saved.
CRM.Workflows.WorkflowServiceCollectionExtensions.AddCrmWorkflows(builder.Services);
// GET /health (liveness) and /health/ready (database, pending migrations, data protection key ring), anonymous.
CRM.Health.CrmHealthChecks.AddCrmHealthChecks(builder.Services);
// Behind a reverse proxy: the client's IP and scheme from X-Forwarded-* (loopback proxies, or ForwardedHeaders:Known*).
CRM.Health.CrmForwardedHeadersOptions.Configure(builder.Services, builder.Configuration);

// ---- CORS: origins from Cors:AllowedOrigins, defaulting to the local frontends ----
const string FrontendCorsPolicy = "Frontend";
var allowedOrigins = builder.Configuration.GetSection("Cors:AllowedOrigins").Get<string[]>()
                     ?? new[] { "http://localhost:4236", "http://localhost:4200", "http://localhost:3000" };
// With credentials (the browser's refresh cookie, mycrm_rt): exact origins only, never "*".
if (allowedOrigins.Any(o => o.Trim() == "*"))
{
    throw new InvalidOperationException("Cors:AllowedOrigins must list exact origins; \"*\" is not allowed with credentials.");
}
// Content-Disposition is exposed so a cross-origin client can read a download's file name (AuditLog/v1/export).
builder.Services.AddCors(options => options.AddPolicy(FrontendCorsPolicy, policy =>
    policy.WithOrigins(allowedOrigins).AllowAnyHeader().AllowAnyMethod().AllowCredentials()
        .WithExposedHeaders("Content-Disposition")));

// ---- Swagger / OpenAPI ----
builder.Services.AddEndpointsApiExplorer();
builder.Services.AddSwaggerGen(c =>
{
    c.SwaggerDoc("v1", new Microsoft.OpenApi.Models.OpenApiInfo
    {
        Title = "CRM API",
        Version = "v1",
        Description = "CRM Service REST API"
    });
    // Sanitizes schema names and prevents unresolvable pointer errors for nested gRPC types.
    c.CustomSchemaIds(type => (type.FullName ?? type.Name).Replace("+", "_").Replace(".", "_"));
    // Multiple controllers share the same route (e.g. POST and PUT on the same path).
    c.ResolveConflictingActions(apiDescriptions => apiDescriptions.First());
    // "Authorize" button: paste an access token (in Development, from POST /api/dev/token).
    var bearer = new Microsoft.OpenApi.Models.OpenApiSecurityScheme
    {
        Type = Microsoft.OpenApi.Models.SecuritySchemeType.Http,
        Scheme = "bearer",
        BearerFormat = "JWT",
        Description = "Access token, without the \"Bearer \" prefix.",
        Reference = new Microsoft.OpenApi.Models.OpenApiReference
        {
            Type = Microsoft.OpenApi.Models.ReferenceType.SecurityScheme,
            Id = "Bearer",
        },
    };
    c.AddSecurityDefinition("Bearer", bearer);
    c.AddSecurityRequirement(new Microsoft.OpenApi.Models.OpenApiSecurityRequirement { [bearer] = Array.Empty<string>() });
});

// ---- Mediator pipeline: logging, then validation, then one transaction per command ----
builder.Services.AddMediatR(conf => conf.RegisterServicesFromAssembly(typeof(Program).Assembly));
builder.Services.AddTransient(typeof(IPipelineBehavior<,>), typeof(LoggingBehavior<,>));
builder.Services.AddTransient(typeof(IPipelineBehavior<,>), typeof(ValidatorBehavior<,>));
// Outside the transaction: workflow events a command queued run after it commits (WF1).
builder.Services.AddTransient(typeof(IPipelineBehavior<,>), typeof(CRM.Workflows.WorkflowDispatchBehavior<,>));
builder.Services.AddTransient(typeof(IPipelineBehavior<,>), typeof(EfTxBehavior<,>));
builder.Services.AddValidatorsFromAssembly(typeof(EventMapper).Assembly);

// ---- Domain events. No event transport yet: integration events are logged and dropped. ----
builder.Services.AddScoped<IEventMapper, EventMapper>();
builder.Services.AddScoped<IEventDispatcher, EventDispatcher>();
builder.Services.AddSingleton<IIntegrationEventPublisher, LoggingIntegrationEventPublisher>();

// ---- gRPC ----
builder.Services.AddTransient<GrpcExceptionInterceptor>();
builder.Services.AddGrpc(options =>
{
    options.Interceptors.Add<GrpcExceptionInterceptor>();
    options.Interceptors.Add<RequireTenantInterceptor>();
    // A file sent as base64 (Attachments Add, FileUrl data: URL) is a third larger than the file:
    // a 3 MB one is about 4 MB, the default limit. 8 MB leaves room for the rest of the message.
    options.MaxReceiveMessageSize = 8 * 1024 * 1024;
});
builder.Services.AddGrpcReflection();

// ---- CRM services ----
builder.Services.AddScoped<IExcelImportService, ExcelImportService>();
builder.Services.AddTransient<IDataSeeder, CRMSeeder>();
// Fake data for local development, after CRMSeeder (it uses its lookups); only the DevSeed:TenantIds tenants get it.
if (builder.Environment.IsDevelopment())
{
    builder.Services.Configure<DevSeed.DevSeedOptions>(builder.Configuration.GetSection(DevSeed.DevSeedOptions.SectionName));
    builder.Services.AddTransient<IDataSeeder, DevSeed.DevDataSeeder>();
}
builder.Services.AddSingleton<ISettings, Settings>();
builder.Services.AddValidations(builder.Configuration, env);
builder.Services.AddTransient<BackgroundServices>();
builder.Services.AddScoped<IHelperMethod, HelperMethod>();

// ---- Background jobs ----
builder.Services.AddHangfire(config => config.UseMemoryStorage());
builder.Services.AddHangfireServer();

var app = builder.Build();
CrmDataProtection.WarnIfKeysUnencrypted(app);

app.UseForwardedHeaders();
// X-Content-Type-Options, X-Frame-Options, Referrer-Policy on every response (errors included).
CRM.Health.SecurityHeaders.UseCrmSecurityHeaders(app);
app.UseCorrelationId();
app.UseSerilogRequestLogging();

app.UseExceptionHandler(exceptionHandlerApp =>
{
    exceptionHandlerApp.Run(async context =>
    {
        context.Response.ContentType = "application/problem+json";

        if (context.RequestServices.GetService<IProblemDetailsService>() is not { } problemDetailsService)
        {
            return;
        }

        var exceptionHandlerFeature = context.Features.Get<IExceptionHandlerFeature>();
        var exception = exceptionHandlerFeature?.Error;
        if (exception is null)
        {
            return;
        }

        (string Detail, string Title, int StatusCode) details = exception switch
        {
            ConflictException => (exception.Message, exception.GetType().Name, StatusCodes.Status409Conflict),
            BuildingBlocks.Exceptions.ValidationException validationException =>
                (exception.Message, exception.GetType().Name, (int)validationException.StatusCode),
            BadRequestException => (exception.Message, exception.GetType().Name, StatusCodes.Status400BadRequest),
            NotFoundException => (exception.Message, exception.GetType().Name, StatusCodes.Status404NotFound),
            UnauthorizedException => (exception.Message, exception.GetType().Name, StatusCodes.Status401Unauthorized),
            CustomForbiddenException => (exception.Message, exception.GetType().Name, StatusCodes.Status403Forbidden),
            AppException => (exception.Message, exception.GetType().Name, StatusCodes.Status400BadRequest),
            ServiceDomainException => (exception.Message, exception.GetType().Name, StatusCodes.Status400BadRequest),
            DbUpdateConcurrencyException => (exception.Message, exception.GetType().Name, StatusCodes.Status409Conflict),
            RpcException => (exception.Message, exception.GetType().Name, StatusCodes.Status400BadRequest),
            // DbUpdateConcurrencyException (a subclass) is matched above, so this only catches the plain save
            // failure. Its own Message is generic ("See the inner exception"); GetBaseException() reaches the
            // inner SqlException whose message names the actual FK / NOT NULL / length constraint that was violated.
            // A delete refused by a foreign key (SQL error 547 on DELETE): the record still has related rows, a 409 that says which.
            DbUpdateException when exception.GetBaseException() is Microsoft.Data.SqlClient.SqlException { Number: 547 } sql
                && sql.Message.Contains("DELETE statement", StringComparison.OrdinalIgnoreCase) =>
                (StillLinkedMessage(sql.Message), "RecordHasRelatedRecords", StatusCodes.Status409Conflict),
            DbUpdateException => (exception.GetBaseException().Message, exception.GetType().Name, StatusCodes.Status500InternalServerError),
            _ => (exception.Message, exception.GetType().Name, StatusCodes.Status500InternalServerError)
        };
        context.Response.StatusCode = details.StatusCode;

        var problem = new ProblemDetailsContext
        {
            HttpContext = context,
            ProblemDetails =
            {
                Title = details.Title,
                Detail = details.Detail,
                Status = details.StatusCode,
            }
        };
        if (exception is CustomException { Errors: not null } customException)
        {
            problem.ProblemDetails.Extensions.Add("errors", customException.Errors);
        }
        if (app.Environment.IsDevelopment())
        {
            problem.ProblemDetails.Extensions.Add("exception", exception.ToString());
        }

        await problemDetailsService.WriteAsync(problem);
    });
});

app.UseStatusCodePages(statusCodeHandlerApp =>
{
    statusCodeHandlerApp.Run(async context =>
    {
        context.Response.ContentType = "application/problem+json";

        if (context.RequestServices.GetService<IProblemDetailsService>() is { } problemDetailsService)
        {
            await problemDetailsService.WriteAsync(new ProblemDetailsContext
            {
                HttpContext = context,
                ProblemDetails =
                {
                    Detail = ReasonPhrases.GetReasonPhrase(context.Response.StatusCode),
                    Status = context.Response.StatusCode
                }
            });
        }
    });
});

// Swagger in every environment, for testing the APIs.
app.UseSwagger();
app.UseSwaggerUI(c =>
{
    c.SwaggerEndpoint("/swagger/v1/swagger.json", "CRM API v1");
    c.RoutePrefix = "swagger";
});

app.UseCors(FrontendCorsPolicy);
// Optional dev auto sign-in (DevAuth:AutoSignInUser, empty = off). Runs in every environment so a value set outside
// Development (Production, Staging, …) stops the app at startup (DevAutoSignInGuardTests); when on, a request without
// a token gets the dev user's token before authentication.
DevSeed.DevAuth.UseDevAutoSignIn(app);
app.UseAuthentication();
app.UseAuthorization();
// After authentication, so a policy can use the caller (API keys are limited per key; /api/auth/* per IP).
app.UseRateLimiter();

app.MapControllers();
CRM.Health.CrmHealthChecks.MapCrmHealthChecks(app);
app.MapCrmSignInEndpoints();
// GET /api/auth/me: the signed-in user and their workspace (not anonymous, not rate limited).
app.MapCrmCurrentUserEndpoint();
app.MapCrmSignupEndpoints();
app.MapCrmAccountRecoveryEndpoints();
CRM.Webhooks.WebhookReceiver.MapCrmWebhookReceiver(app);
// GET/POST /api/webhooks/whatsapp and /api/webhooks/instagram: the Meta apps' callbacks (verify token, X-Hub-Signature-256),
// routed by phone number id / Instagram account id.
CRM.Conversations.Meta.MetaCallback.MapMetaCallbacks(app);
// GET /api/webhooks/linkedin/{endpointId}?challengeCode=…: LinkedIn's webhook validation (only with LinkedIn:ClientSecret).
CRM.Conversations.LinkedIn.LinkedInChallenge.MapLinkedInChallenge(app);
// /hubs/crm: real-time hints for staff screens (after authorization: its tenant gate needs the caller).
CRM.Realtime.CrmRealtimeExtensions.MapCrmRealtime(app);
app.UseGRPC_Services();
if (app.Environment.IsDevelopment())
{
    app.MapGrpcReflectionService();
    // POST /api/dev/token: an access token for a dev user, without a password.
    DevSeed.DevAuth.MapDevTokenEndpoint(app);
}

// Mapped as an endpoint so the default "signed-in staff" policy does not apply to it; Hangfire's own filter still
// limits the dashboard to local requests, as before.
app.MapHangfireDashboard().AllowAnonymous();

await app.MigrateAuthDatabaseAsync();
await app.UseCustomMigrationsWithStartupSeeding<ApplicationDbContext>();
if (app.Environment.IsDevelopment())
{
    await DevSeed.DevAuth.SeedDevUsersAsync(app);
}

#region Background Jobs
// Ensure reference data: seeders for every active tenant (idempotent), so new reference data reaches existing tenants.
RecurringJob.AddOrUpdate<CRM.Tenants.TenantReferenceDataJob>(
    "ensure-tenant-reference-data",
    job => job.EnsureAllAsync(),
    Cron.Daily()
);
// Meeting Reminder
RecurringJob.AddOrUpdate<BackgroundServices>(
    "check-meetings-and-send-emails",
    service => service.CheckMeetingsAndSendEmails(),
    Cron.Daily() // every day at midnight
);
// Start Activity Reminder
RecurringJob.AddOrUpdate<BackgroundServices>(
    "check-start-activities-and-send-emails",
    service => service.CheckActivitiesAndSendEmails(),
    Cron.Daily()
);
// End Activity Reminder
RecurringJob.AddOrUpdate<BackgroundServices>(
    "check-ended-activities-and-send-emails",
    service => service.CheckEndedActivitiesAndSendEmails(),
    Cron.Daily()
);
// End opportunity Reminder
RecurringJob.AddOrUpdate<BackgroundServices>(
    "check-ended-opportunity",
    service => service.CheckEndedOpportunity(),
    Cron.Daily()
);
// Case SLA Breach Check & Auto-Escalation: SLA deadlines are measured in hours, so every hour.
RecurringJob.AddOrUpdate<BackgroundServices>(
    "check-overdue-cases-and-escalate",
    service => service.CheckOverdueCasesAndEscalate(),
    Cron.Hourly()
);
// Channel webhook deliveries not processed on receipt, or failed: retried every minute (the rows are the queue).
RecurringJob.AddOrUpdate<BackgroundServices>(
    "retry-channel-deliveries",
    service => service.RetryChannelDeliveries(),
    Cron.Minutely()
);
// Conversation replies not sent on save, or failed with attempts left: retried every minute (the rows are the queue).
RecurringJob.AddOrUpdate<BackgroundServices>(
    "dispatch-queued-messages",
    service => service.DispatchQueuedMessages(),
    Cron.Minutely()
);
// Conversations past their first-response target with no reply: marked breached and announced every minute.
RecurringJob.AddOrUpdate<BackgroundServices>(
    "check-conversation-sla",
    service => service.CheckConversationSla(),
    Cron.Minutely()
);
// Email channels with IMAP settings: new mail read from the mailbox every minute (EmailInboxPoller).
RecurringJob.AddOrUpdate<BackgroundServices>(
    "poll-email-inboxes",
    service => service.PollEmailInboxes(),
    Cron.Minutely()
);
// Task and meeting reminders (Set Reminder): offsets go down to 15 minutes, so every minute.
RecurringJob.AddOrUpdate<BackgroundServices>(
    "send-activity-reminders",
    service => service.SendActivityReminders(),
    Cron.Minutely()
);
#endregion

app.Run();

/// <summary>Public so the integration tests can host the app (WebApplicationFactory&lt;Program&gt;).</summary>
public partial class Program
{
    /// <summary>
    /// Why a delete was refused by a foreign key, in words: SQL names the table that still points at the record
    /// ('… table "CRM.EmailMessage", column 'LeadId'.'), which is said as "related email message records".
    /// </summary>
    internal static string StillLinkedMessage(string sqlMessage)
    {
        var match = System.Text.RegularExpressions.Regex.Match(sqlMessage, "table \"(?:[^.\"]+\\.)?([^\"]+)\"");
        var table = match.Success ? match.Groups[1].Value : "";
        var words = System.Text.RegularExpressions.Regex.Replace(table, "(?<=[a-z])(?=[A-Z])", " ").ToLowerInvariant();
        return string.IsNullOrWhiteSpace(words)
            ? "This record cannot be deleted: other records still refer to it."
            : $"This record cannot be deleted: it still has related {words} records. Remove or reassign them first.";
    }
}
