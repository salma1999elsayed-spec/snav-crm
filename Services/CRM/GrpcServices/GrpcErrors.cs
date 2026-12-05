using Grpc.Core;

namespace CRM.GrpcServices
{
    using BuildingBlocks;
    using BuildingBlocks.Exceptions;

    /// <summary>
    /// Fills a response envelope's status, title and errors from an exception, the way
    /// GrpcCampaignServer.ApplyError does. Shared by the catalog, category and product-category servers.
    /// </summary>
    internal static class GrpcErrors
    {
        public static void Apply(ILogger logger, string server, string action, Exception ex, ServerCallContext context,
            Google.Protobuf.Collections.MapField<string, string> errors, Action<int> setStatus, Action<string> setTitle)
        {
            var details = ex.GetExceptionDetails();
            logger.LogWarning("CorrelationId:{CorrelationId}, GrpcService:{GrpcService}, Action:{Action}, tenantid:{tenantid} Exception:{Exception} StackTrace:{StackTrace}",
                context.RequestHeaders.GetValue(AppConstants.CorrelationId), server, action,
                context.RequestHeaders.GetValue(AppConstants.TenantId)?.ToString(), details, ex.StackTrace);

            if (details != null)
            {
                setStatus(details.StatusCode);
                setTitle(details.Title);
                if (details.Errors is not null)
                {
                    var errorsStr = Newtonsoft.Json.JsonConvert.SerializeObject(details.Errors);
                    Newtonsoft.Json.JsonConvert.DeserializeObject<Dictionary<string, string[]>>(errorsStr)!.ToList()
                        .ForEach(f => errors[f.Key] = string.Join(", ", f.Value));
                }
                else
                {
                    errors[details.Title] = details.Detail;
                }
            }
            else
            {
                errors["ex"] = ex.Message;
            }
        }

        public static string? EmptyToNull(string? value) => string.IsNullOrWhiteSpace(value) ? null : value.Trim();

        public static Guid ParseId(string? id) =>
            Guid.TryParse(id, out var parsed) ? parsed : throw new BuildingBlocks.Exceptions.ValidationException("Id is invalid format " + id);

        /// <summary>Reads a Guid filter such as "CatalogId" from a GetAll/GetPage request.</summary>
        public static Guid? GuidFilter(Google.Protobuf.Collections.MapField<string, App.Grpc.Protobuf.Common.v1.DTO.CommonPropFilterItemDto>? filters, string key) =>
            filters != null && filters.TryGetValue(key, out var filter) ? filter.Value.String_To_guid_OrNull() : null;
    }
}
