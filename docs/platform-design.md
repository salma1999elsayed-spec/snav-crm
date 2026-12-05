# Platform library design (replacement for GNavBuildingBlocks)

Status: design only, no code yet. Every signature below comes from how the CRM code uses the type (call sites,
inheritance, constructor calls, the EF model snapshot). Nothing is taken from the GNavBuildingBlocks or KitSys
packages; when the CRM code does not pin a behaviour down, the choice here is ours and is marked **Decision**.

## Project

- `Services/Platform/Platform.csproj`: `Microsoft.NET.Sdk`, `net8.0`, `<FrameworkReference Include="Microsoft.AspNetCore.App" />`, nullable on.
- Referenced by `Services/CRM/CRM.csproj` (`<ProjectReference>`) and added to `CRM.sln`.
- Packages (all nuget.org): `MediatR [12.5.0]`, `FluentValidation 12.0.0` (+ `DependencyInjectionExtensions`),
  `Mapster 7.4.0` (+ `Mapster.DependencyInjection 1.0.1`), `Microsoft.EntityFrameworkCore.SqlServer 8.0.30`,
  `Microsoft.EntityFrameworkCore.Design 8.0.30` (for the design-time factory), `Grpc.AspNetCore 2.83.0`,
  `Microsoft.AspNetCore.Authentication.JwtBearer 8.0.x`, `Serilog.AspNetCore`, `Serilog.Settings.Configuration`, `Serilog.Sinks.Console`.
- Namespaces stay as the CRM code imports them (`BuildingBlocks.*`, `BuildingBlocks.EFCore.Design`), so the CRM
  files compile without edits. Renamed in the rebranding phase.
- Also replaces `KitSys.BuildingBlocks.EntityFrameworkCore.Design` (only `AbstractDesignTimeDbContextFactory<T>` is used, in
  `Data/ApplicationDbContext.cs`), so that package reference and the KitSys NuGet feeds can go.

## (a) CQRS and pipeline behaviors

Usage: 198 commands, 177 queries, all generic, all records sent with `Mediator.Send(...)` (844 `Send` calls, no `Publish`).
Commands often also implement `IInternalCommand`.

```csharp
namespace BuildingBlocks.Core.CQRS;
public interface ICommand<out TResponse> : MediatR.IRequest<TResponse> { }
public interface ICommandHandler<in TCommand, TResponse> : MediatR.IRequestHandler<TCommand, TResponse>
    where TCommand : ICommand<TResponse> { }
public interface IQuery<out TResponse> : MediatR.IRequest<TResponse> { }
public interface IQueryHandler<in TQuery, TResponse> : MediatR.IRequestHandler<TQuery, TResponse>
    where TQuery : IQuery<TResponse> { }
```

Registered open-generic in `Program.cs` as `IPipelineBehavior<,>`, in this order: Logging, Validator, EfTx.

```csharp
namespace BuildingBlocks.Behaviors;
public sealed class LoggingBehavior<TRequest, TResponse> : IPipelineBehavior<TRequest, TResponse> where TRequest : notnull
{ public LoggingBehavior(ILogger<LoggingBehavior<TRequest, TResponse>> logger); /* logs name, elapsed ms, failure */ }

public sealed class ValidatorBehavior<TRequest, TResponse> : IPipelineBehavior<TRequest, TResponse> where TRequest : notnull
{ public ValidatorBehavior(IEnumerable<FluentValidation.IValidator<TRequest>> validators); }
```

**Decision:** `ValidatorBehavior` throws `BuildingBlocks.Exceptions.ValidationException` with `Errors` filled
(property name → messages), so the existing exception handler in `Program.cs` maps it to 400 with an `errors` extension.

`EfTxBehavior<,>` is in (d).

## (b) Exceptions and exception handling

Usage: every exception is built with one `string` argument; `Errors` is set in object initializers with
`Dictionary<string, string[]>`; `Program.cs` pattern-matches `ConflictException`, `ValidationException`
(reads `.StatusCode`, cast to `int`), `BadRequestException`, `NotFoundException`, `AppException`,
`ServiceDomainException` and `CustomException` (reads `.Errors`). 29 domain exceptions derive from
`ServiceDomainException` with `(string)` and `(string, Exception)` base calls.

```csharp
namespace BuildingBlocks.Exceptions;
public abstract class CustomException : Exception
{
    protected CustomException(string message, HttpStatusCode statusCode, Exception? inner = null);
    public HttpStatusCode StatusCode { get; }
    public IDictionary<string, string[]>? Errors { get; set; }
}
public class ValidationException       : CustomException { public ValidationException(string message); }      // 400, 260 sites
public class NotFoundException         : CustomException { public NotFoundException(string message); }        // 404, 103 sites
public class ConflictException         : CustomException { public ConflictException(string message); }        // 409, 149 sites
public class CustomForbiddenException  : CustomException { public CustomForbiddenException(string message); } // 403, 10 sites
public class InternalServerException   : CustomException { public InternalServerException(string message); }  // 500, 11 sites
public class BadRequestException       : CustomException { public BadRequestException(string message); }      // 400, Program.cs only
public class AppException              : CustomException { public AppException(string message); }             // 400, Program.cs only
public abstract class ServiceDomainException : Exception
{ protected ServiceDomainException(string message); protected ServiceDomainException(string message, Exception inner); }

public sealed class GrpcExceptionInterceptor : Grpc.Core.Interceptors.Interceptor
{ public GrpcExceptionInterceptor(ILogger<GrpcExceptionInterceptor> logger); /* maps the types above to StatusCode.InvalidArgument/NotFound/AlreadyExists/PermissionDenied/Internal */ }
```

- `ServiceDomainException` is a plain `Exception`, since `Program.cs` matches it on its own arm (400).
- `ValidationException` keeps its name even though FluentValidation has one too; files that import both already qualify it.
- **Global exception middleware:** `Program.cs` already has a complete `UseExceptionHandler` + ProblemDetails mapping.
  **Decision:** keep it for now; move it into Platform as `app.UseCustomExceptionHandler()` when `Program.cs` is rewritten.

## (c) Domain model and events

Usage: 72 entities are `record X : Aggregate<Guid>`; 135 files call `entity.AddDomainEvent(evt)`; code reads and writes
`TenantId` (77 files), `CreatedAt` (64), `CreatedBy` (59), `LastModified` (34), `LastModifiedBy` (33); one generic helper
uses `where TSource : Aggregate<TId>` and `x.CreatedAt`. Columns from the model snapshot: `Id` uniqueidentifier
(generated on add), `TenantId` nvarchar(250) required + index, `CreatedAt` datetime2, `CreatedBy` nvarchar(250) required,
`LastModified` datetime2 null, `LastModifiedBy` nvarchar(250) null. Nothing reads the event list back in CRM code.

```csharp
namespace BuildingBlocks.Core.Model;
public abstract record Aggregate<TId>
{
    public TId Id { get; set; } = default!;
    public string TenantId { get; set; } = string.Empty;
    public DateTime CreatedAt { get; set; }
    public string CreatedBy { get; set; } = string.Empty;
    public DateTime? LastModified { get; set; }
    public string? LastModifiedBy { get; set; }

    public void AddDomainEvent(IDomainEvent domainEvent);
    public IReadOnlyCollection<IDomainEvent> GetDomainEvents();   // for the dispatcher
    public void ClearDomainEvents();
}

namespace BuildingBlocks.Core.Event;
public interface IDomainEvent { }        // 135 event records
public interface IInternalCommand { }    // marker on 153 commands
public interface IIntegrationEvent { }   // marker only; needed by IEventMapper's signature (event bus itself is out of scope)

namespace BuildingBlocks.Core;
public interface IEventMapper            // implemented by CRM's EventMapper
{
    IIntegrationEvent? MapToIntegrationEvent(IDomainEvent @event);
    IInternalCommand? MapToInternalCommand(IDomainEvent @event);
    IInternalCommand? MapToInternalCommand(IIntegrationEvent @event);
}
public interface IEventDispatcher { Task DispatchAsync(IEnumerable<IDomainEvent> events, CancellationToken ct); }
public sealed class EventDispatcher : IEventDispatcher { public EventDispatcher(IEventMapper mapper, ISender sender, IIntegrationEventPublisher publisher); }
public interface IIntegrationEventPublisher { Task PublishAsync(IIntegrationEvent @event, CancellationToken ct); }
```

- The event list is a private field (not a property), so EF and record equality ignore it.
- **Decision:** `EventDispatcher` sends each mapped internal command through MediatR and passes each mapped
  integration event to `IIntegrationEventPublisher`. Until the event bus decision, the default publisher logs and drops.
  (Today that affects send-mail and notification events.)
- `IEventMapper` return types are nullable because `EventMapper` returns `null` from its default arms.

## (d) EF Core

Usage: one `ApplicationDbContext : AppDbContextBase` with ctor
`(DbContextOptions<ApplicationDbContext>, ServiceDbOptions<ApplicationDbContext>, ICurrentTenantAndUserProvider)`,
`override string DefaultSchemaBuilder => "CRM"`, calls `base.OnModelCreating`; comment says migration history lives in
`CRM.__EFMigrationsHistory`. 68 configs `: DomainEfConfigBase<T>` with `override Configure(EntityTypeBuilder<T>)` that call
`base.Configure(entity)` first. `CRMSeeder : IDataSeeder` with `SeedAllAsync(CancellationToken = default)`, and a generic
helper constrained `where TContext : DbContext, IDbContext`. 10 migrations `: AbstractCustomEfCoreMigration` override
`protected void InternalUp/InternalDown(MigrationBuilder)`. Code comments: EfTxBehavior wraps a command in one
transaction and commits what the handler saved. Config: `ServiceDbOptions:ConnectionString` in appsettings.

```csharp
namespace BuildingBlocks.EFCore;
public interface IDbContext
{
    Task BeginTransactionAsync(CancellationToken ct = default);
    Task CommitTransactionAsync(CancellationToken ct = default);
    Task RollbackTransactionAsync(CancellationToken ct = default);
    bool HasActiveTransaction { get; }
    IReadOnlyList<IDomainEvent> TakeDomainEvents();   // collects and clears events from tracked aggregates
}
public class ServiceDbOptions { public string ConnectionString { get; set; } = ""; }
public class ServiceDbOptions<TContext> : ServiceDbOptions where TContext : DbContext { }

public abstract class AppDbContextBase : DbContext, IDbContext
{
    protected AppDbContextBase(DbContextOptions options, ServiceDbOptions serviceDbOptions, ICurrentTenantAndUserProvider currentTenantAndUserProvider);
    public virtual string DefaultSchemaBuilder => "dbo";
    protected override void OnModelCreating(ModelBuilder builder);                 // HasDefaultSchema(DefaultSchemaBuilder)
    public override Task<int> SaveChangesAsync(CancellationToken ct = default);   // audit stamping, see below
}

public sealed class EfTxBehavior<TRequest, TResponse> : IPipelineBehavior<TRequest, TResponse> where TRequest : notnull
{ public EfTxBehavior(IDbContext db, IEventDispatcher dispatcher, ILogger<EfTxBehavior<TRequest, TResponse>> logger); }

public interface IDataSeeder { Task SeedAllAsync(CancellationToken cancellationToken = default); }

public static class EfCoreExtensions
{
    public static IServiceCollection AddCustomDbContext<TContext>(this IServiceCollection services) where TContext : AppDbContextBase;
    public static Task UseCustomMigrationsWithSeederForAllTenant<TContext>(this WebApplication app) where TContext : DbContext;
}

namespace BuildingBlocks.Persistence.EfConfig;
public abstract class DomainEfConfigBase<TEntity> : IEntityTypeConfiguration<TEntity> where TEntity : class
{ public virtual void Configure(EntityTypeBuilder<TEntity> entity); }

namespace BuildingBlocks.EFCore.Migrations;
public abstract class AbstractCustomEfCoreMigration : Migration
{
    protected abstract void InternalUp(MigrationBuilder migrationBuilder);
    protected abstract void InternalDown(MigrationBuilder migrationBuilder);
    protected sealed override void Up(MigrationBuilder b) => InternalUp(b);
    protected sealed override void Down(MigrationBuilder b) => InternalDown(b);
}

namespace BuildingBlocks.EFCore.Design;
public abstract class AbstractDesignTimeDbContextFactory<TContext> : IDesignTimeDbContextFactory<TContext> where TContext : DbContext
{ public TContext CreateDbContext(string[] args); }   // reads appsettings(.Development).json, uses a design-time user provider
```

- `DomainEfConfigBase.Configure` must reproduce the snapshot exactly: `HasKey("Id")`, `TenantId` required, max 250,
  indexed; `CreatedBy` required, max 250; `LastModifiedBy` max 250; `ToTable(typeof(TEntity).Name)`. It uses string
  property names, so the constraint can stay `class`.
- **Acceptance test for (d):** with Platform in place, `dotnet ef migrations add PlatformCheck` must produce empty
  `Up`/`Down`. If it doesn't, the base configuration is wrong; delete that migration either way.
- `AddCustomDbContext`: SQL Server from `ServiceDbOptions:ConnectionString`, `MigrationsHistoryTable("__EFMigrationsHistory", schema)`,
  registers `ServiceDbOptions<TContext>` and `IDbContext → TContext` (scoped).
- `SaveChangesAsync` **Decision:** stamps `TenantId` (only if empty), `CreatedAt`/`CreatedBy` on Added (only if empty, since
  22 call sites already set `CreatedBy`), `LastModified`/`LastModifiedBy` on Modified (only if not already set this save,
  since about 30 call sites set them). User id falls back to `"0"`, which matches the call sites.
- **Decision:** no global tenant query filter yet. The code filters by tenant explicitly in places; adding a filter
  would change query results. Revisit with the tenancy decision.
- `EfTxBehavior` **Decision:** only for `ICommand<>` requests (queries pass through). If a transaction is already open,
  just call `next()`. Otherwise begin, `next()`, `SaveChangesAsync`, dispatch `TakeDomainEvents()`, commit; roll back on exception.
- `UseCustomMigrationsWithSeederForAllTenant`: until tenancy is decided, this migrates the one database and runs every
  registered `IDataSeeder`. The name is kept so `Program.cs` compiles.

## (e) Web

Usage: 302 endpoints `: ServiceControllerBase`, ctor `base(logger)` with `ILogger<ServiceControllerBase>` or `ILogger<TheEndpoint>`;
they use `Mediator.Send` (305), `_logger` (249), `validResult.AddToModelState(this.ModelState)` (215, not defined in CRM).
Routes are `api/{__tenant__}/...`. `ICurrentTenantAndUserProvider` calls: `GetCurrentUserId()` (120, used with `?? "0"`),
`GetCurrentTenantId()` (5), `GetCurrentUserEmailOrGhost()` (1), `GetCurrentUserRoles()` (1, passed to `IsAdmin(string? roles)`).
gRPC servers (66) read the tenant from request header `AppConstants.TenantId` (368 sites).

```csharp
namespace BuildingBlocks.Web;
public abstract class ServiceControllerBase : ControllerBase
{
    protected readonly ILogger _logger;
    protected ServiceControllerBase(ILogger logger);
    protected IMediator Mediator { get; }        // resolved lazily from HttpContext.RequestServices
}
public static class ValidationResultExtensions
{ public static void AddToModelState(this FluentValidation.Results.ValidationResult result, ModelStateDictionary modelState); }

public interface ICurrentTenantAndUserProvider
{
    string? GetCurrentUserId();
    string? GetCurrentTenantId();
    string GetCurrentUserEmailOrGhost();
    string? GetCurrentUserRoles();    // comma-separated
}
public sealed class CurrentTenantAndUserProvider : ICurrentTenantAndUserProvider
{ public CurrentTenantAndUserProvider(IHttpContextAccessor accessor, IConfiguration configuration); }
```

`CurrentTenantAndUserProvider`:
- **Tenant:** route value `__tenant__` (REST). Falls back to the `AppConstants.TenantId` request header, which gRPC
  calls need because they have no route. Outside a request, null.
- **User:** JWT claims. Id is `sub`, falling back to `ClaimTypes.NameIdentifier`. Email is `email`, falling back to
  `ClaimTypes.Email`, then `AppOptions:GhostEmail` from config. Roles are all `role` / `ClaimTypes.Role` claims joined with `,`.
- JWT validation itself (`AddAuthentication().AddJwtBearer(...)`) is added in Platform as
  `services.AddCustomJwtAuthentication(configuration)`. CRM does not register authentication today; it came from
  the GNavTenants/startup extensions. `Program.cs` already calls `UseAuthentication()`.

## (f) AppConstants, logging and other startup helpers

```csharp
namespace BuildingBlocks;
public static class AppConstants
{
    public const string TenantId = "...";        // header name, see open question 1
    public const string CorrelationId = "...";   // header name
}

namespace BuildingBlocks.Logging;     // global using in GlobalUsings.cs
public static class SerilogExtensions
{ public static WebApplicationBuilder AddCustomSerilog(this WebApplicationBuilder builder, IWebHostEnvironment env); }
// ReadFrom.Configuration("Serilog"), Enrich.FromLogContext(), console sink; LogContext.PushProperty is used in 4 files.

namespace BuildingBlocks.Mapster;
public static class MapsterExtensions
{ public static IServiceCollection AddCustomMapster(this IServiceCollection services, Assembly assembly); }
// TypeAdapterConfig.GlobalSettings.Scan(assembly) (picks up LeadsMapping : IRegister), AddSingleton(config), AddScoped<IMapper, ServiceMapper>()

namespace BuildingBlocks.Web;
public static class CorrelationIdExtensions
{ public static IApplicationBuilder UseCorrelationId(this IApplicationBuilder app); }
// reads or creates the AppConstants.CorrelationId header, echoes it on the response, pushes it to LogContext
```

- `appsettings.json` has a `LogOptions` section (Level, Elastic, Sentry, File, LogTemplate). **Decision:** use
  standard `Serilog` configuration instead and drop `LogOptions` with the Elastic/Sentry settings.

## Not in this design (next phase)

| Area | CRM usage | Notes |
|---|---|---|
| Event bus | `AddCustomEventBus`, `UseCustomEventBus` (2×), `IIntegrationEventHandler<>` (5), `IntegrationEvent`, `EventNameAttribute`, `IEventConsumeContext` (4) | GNavHR consumers and the ERP consumer |
| GNavTenants | `AddCustomMultiTenant`, `IGNavTenantsService` (6), `ApplicationTenantInfo`, `CreateTenantAsyncScope` (BackgroundServices) | per-tenant DB/scope |
| ServiceContracts | `[ModuleApiController(...)]` on 49 controllers, `ModuleContract`, integration events | the 49 controllers won't compile until this is decided |
| gRPC clients | `AddCustomGrpcClient<T>` (59 calls: ERP + GNavHR) | goes away with ERP/HR removal |
| `UseCustom_01_AfterBuild`, `UseCustom_02_AfterMappingGrpcs`, `UseCustom_03_BeforeRun` | Program.cs only | behaviour unknown from CRM code; **Decision:** don't recreate them, make `Program.cs` explicit when it is rewritten |

## Program.cs

It is the composition root and still wires the original platform pieces: ERP clients, GNavHR, event bus, multi-tenant, the
`staging.stage.snav.ai` CORS origin, and the old Swagger title. It also has a dead
`AddAutoMapper(typeof(LeadsMapping))` line (`LeadsMapping` is a Mapster `IRegister`), which fails now that AutoMapper is gone.
**Decision:** `Program.cs` is the one CRM file this phase edits, apart from the 959 that compile unchanged.

## Decisions after review (2026-11-26)

1. **Header names:** `AppConstants.TenantId = "X-Tenant-Id"`, `AppConstants.CorrelationId = "X-Correlation-Id"`.
   There are no external gRPC callers; this contract is ours.
2. **Ghost email:** `GetCurrentUserEmailOrGhost()` returns `"system"` when there is no email claim.
3. **JWT:** `AddCustomJwtAuthentication(configuration)` registers JwtBearer with `Authority` and `Audience` read from
   configuration (`Authentication:Authority`, `Authentication:Audience`). No authority is hard-coded.
4. **Tenancy:** under analysis; a global query filter is proposed separately and is not part of the first implementation.
5. **`[ModuleApiController]`:** under analysis; a minimal replacement is proposed separately.
6. **Package versions:** EF Core packages at 8.0.30, the version the CRM already resolves.

## Changes made during implementation

- **`ExceptionDetails` / `GetExceptionDetails()`** (not in the original design): 368 calls in 53 gRPC files read
  `StatusCode` (int), `Title`, `Detail`, `Errors`. Same status mapping as the HTTP exception handler.
- **Namespace `BuildingBlocks.Core`** for `GetExceptionDetails()` and `AppConstants` (design said `BuildingBlocks`):
  21 gRPC files use them with no `using` other than the CRM's global usings.
- **`IHasDomainEvents`**: non-generic interface on `Aggregate<TId>` so the DbContext can collect events.
- **`AbstractCustomEfCoreModelSnapshot`** (not in the original design): the model snapshot derives from it; it adds nothing to `ModelSnapshot`.
- **Ordering:** `ValidatorBehavior` shipped with the exceptions group; the `ICurrentTenantAndUserProvider` interface with
  the EF group and `AppConstants` with the web group, because each is needed there.
- **`UseCustomMigrationsWithSeederForAllTenant`** returns `Task` and is awaited in `Program.cs`.
