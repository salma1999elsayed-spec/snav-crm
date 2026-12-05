using BuildingBlocks;
using BuildingBlocks.Exceptions;
using BuildingBlocks.UtilsExtensions;
using Google.Protobuf.Collections;
using Grpc.Core;
using Newtonsoft.Json;

namespace CRM.GrpcServices
{
    /// <summary>
    /// Fills a reply's status, title and errors from an exception, as the record services' own HandleException
    /// does, for replies of any message type (the paged lists' replies are not the services' single-record ones).
    /// </summary>
    public static class GrpcErrorReply
    {
        public static void Fill(Exception ex, ILogger logger, ServerCallContext context, string service, string action,
            Action<int> setStatus, Action<string> setTitle, MapField<string, string> errors)
        {
            var details = ex.GetExceptionDetails();
            logger.LogWarning("CorrelationId:{CorrelationId}, GrpcService:{GrpcService}, Action:{Action}, tenantid:{tenantid} Exception:{Exception} StackTrace:{StackTrace}",
                context.RequestHeaders.GetValue(AppConstants.CorrelationId), service, action, context.RequestHeaders.GetValue(AppConstants.TenantId)?.ToString(), details, ex.StackTrace);

            if (details is null)
            {
                setStatus(500);
                errors.Add("ex", ex.Message);
                return;
            }
            setStatus(details.StatusCode);
            setTitle(details.Title);
            if (details.Errors is null)
            {
                errors.Add(details.Title, details.Detail);
                return;
            }
            var flat = JsonConvert.DeserializeObject<Dictionary<string, string[]>>(JsonConvert.SerializeObject(details.Errors));
            foreach (var (key, values) in flat ?? new())
                errors.Add(key, string.Join(", ", values));
        }
    }
}
