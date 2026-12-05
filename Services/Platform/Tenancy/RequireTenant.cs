using System.Security.Claims;
using BuildingBlocks.Web;
using Grpc.Core;
using Grpc.Core.Interceptors;
using Microsoft.AspNetCore.Http;
using Microsoft.AspNetCore.Mvc;
using Microsoft.AspNetCore.Mvc.Filters;

namespace BuildingBlocks.Tenancy;

/// <summary>
/// Why a call is rejected: 400 for a missing or unknown tenant, 403 for a tenant that is not active or that the
/// caller's token is not for.
/// </summary>
internal sealed record TenantProblem(int StatusCode, string Title, string Detail);

internal static class TenantCheck
{
    public const string TenantRequired = "TenantRequired";
    public const string TenantInactive = "TenantInactive";
    public const string TenantMismatch = "TenantMismatch";

    /// <summary>
    /// Null when the call may go on. The tenant must be present and known (else 400) and active (else 403
    /// TenantInactive, with the reason). When the caller is authenticated, their token's "tid" must be that tenant
    /// (else 403 TenantMismatch); a token without "tid" is refused too.
    /// </summary>
    public static async Task<TenantProblem?> ProblemAsync(ICurrentTenantAndUserProvider provider, ITenantRegistry registry,
        ClaimsPrincipal? user, CancellationToken cancellationToken)
    {
        var tenantId = provider.GetCurrentTenantId();
        if (string.IsNullOrWhiteSpace(tenantId))
        {
            return new(StatusCodes.Status400BadRequest, TenantRequired,
                "A tenant is required: the {__tenant__} route segment (REST) or the X-Tenant-Id header (gRPC).");
        }

        var tenant = await registry.FindAsync(tenantId, cancellationToken);
        if (tenant is null)
        {
            return new(StatusCodes.Status400BadRequest, TenantRequired, $"Unknown tenant '{tenantId}'.");
        }

        if (!tenant.IsActive)
        {
            return new(StatusCodes.Status403Forbidden, TenantInactive, tenant.Status switch
            {
                TenantStatus.Suspended => $"Tenant '{tenantId}' is suspended.",
                TenantStatus.PendingVerification => $"Tenant '{tenantId}' is waiting for verification.",
                _ => $"Tenant '{tenantId}' is not active.",
            });
        }

        if (user?.Identity?.IsAuthenticated != true)
        {
            return null;
        }

        var tokenTenant = user.FindFirst(AppClaims.TenantId)?.Value;
        if (string.IsNullOrWhiteSpace(tokenTenant))
        {
            return new(StatusCodes.Status403Forbidden, TenantMismatch, "The access token has no tenant.");
        }

        return string.Equals(tokenTenant.Trim(), tenantId.Trim(), StringComparison.OrdinalIgnoreCase)
            ? null
            : new(StatusCodes.Status403Forbidden, TenantMismatch, $"The access token is not valid for tenant '{tenantId}'.");
    }
}

/// <summary>
/// Rejects controller requests without a known tenant with 400, for an inactive tenant with 403 TenantInactive, and
/// authenticated requests for another tenant than their token's with 403 TenantMismatch.
/// </summary>
public sealed class RequireTenantFilter : IAsyncResourceFilter
{
    private readonly ICurrentTenantAndUserProvider _provider;
    private readonly ITenantRegistry _registry;

    public RequireTenantFilter(ICurrentTenantAndUserProvider provider, ITenantRegistry registry)
    {
        _provider = provider;
        _registry = registry;
    }

    public async Task OnResourceExecutionAsync(ResourceExecutingContext context, ResourceExecutionDelegate next)
    {
        var http = context.HttpContext;
        if (await TenantCheck.ProblemAsync(_provider, _registry, http.User, http.RequestAborted) is { } problem)
        {
            context.Result = new ObjectResult(new ProblemDetails
            {
                Status = problem.StatusCode,
                Title = problem.Title,
                Detail = problem.Detail,
            })
            { StatusCode = problem.StatusCode };
            return;
        }

        await next();
    }
}

/// <summary>
/// Rejects gRPC calls without a known tenant with InvalidArgument (gRPC's 400), and calls for an inactive tenant or,
/// when authenticated, for another tenant than their token's with PermissionDenied (gRPC's 403).
/// </summary>
public sealed class RequireTenantInterceptor : Interceptor
{
    private readonly ICurrentTenantAndUserProvider _provider;
    private readonly ITenantRegistry _registry;

    public RequireTenantInterceptor(ICurrentTenantAndUserProvider provider, ITenantRegistry registry)
    {
        _provider = provider;
        _registry = registry;
    }

    public override async Task<TResponse> UnaryServerHandler<TRequest, TResponse>(
        TRequest request, ServerCallContext context, UnaryServerMethod<TRequest, TResponse> continuation)
    {
        await CheckAsync(context);
        return await continuation(request, context);
    }

    public override async Task<TResponse> ClientStreamingServerHandler<TRequest, TResponse>(
        IAsyncStreamReader<TRequest> requestStream, ServerCallContext context, ClientStreamingServerMethod<TRequest, TResponse> continuation)
    {
        await CheckAsync(context);
        return await continuation(requestStream, context);
    }

    public override async Task ServerStreamingServerHandler<TRequest, TResponse>(
        TRequest request, IServerStreamWriter<TResponse> responseStream, ServerCallContext context, ServerStreamingServerMethod<TRequest, TResponse> continuation)
    {
        await CheckAsync(context);
        await continuation(request, responseStream, context);
    }

    public override async Task DuplexStreamingServerHandler<TRequest, TResponse>(
        IAsyncStreamReader<TRequest> requestStream, IServerStreamWriter<TResponse> responseStream, ServerCallContext context, DuplexStreamingServerMethod<TRequest, TResponse> continuation)
    {
        await CheckAsync(context);
        await continuation(requestStream, responseStream, context);
    }

    private async Task CheckAsync(ServerCallContext context)
    {
        if (await TenantCheck.ProblemAsync(_provider, _registry, context.GetHttpContext()?.User, context.CancellationToken) is { } problem)
        {
            var code = problem.StatusCode == StatusCodes.Status403Forbidden ? StatusCode.PermissionDenied : StatusCode.InvalidArgument;
            throw new RpcException(new Status(code, problem.Detail), new Metadata { { "error-type", problem.Title } });
        }
    }
}
