// In BuildingBlocks.Core (a global using in the CRM): gRPC servers use these without importing BuildingBlocks.
namespace BuildingBlocks.Core;

public static class AppConstants
{
    /// <summary>Request header carrying the tenant id (gRPC calls; REST calls use the route).</summary>
    public const string TenantId = "X-Tenant-Id";

    /// <summary>Request/response header correlating a call across logs.</summary>
    public const string CorrelationId = "X-Correlation-Id";
}
