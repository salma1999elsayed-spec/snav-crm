using BuildingBlocks.Core;
using Microsoft.AspNetCore.Builder;
using Microsoft.AspNetCore.Http;
using Serilog.Context;

namespace BuildingBlocks.Web;

public static class CorrelationIdExtensions
{
    private const int MaxLength = 128;

    /// <summary>
    /// Uses the caller's <see cref="AppConstants.CorrelationId"/> header (or a new id), echoes it on the response,
    /// and adds it to every log event written while the request runs.
    /// </summary>
    public static IApplicationBuilder UseCorrelationId(this IApplicationBuilder app) =>
        app.Use(async (context, next) =>
        {
            var incoming = context.Request.Headers[AppConstants.CorrelationId].ToString();
            var correlationId = string.IsNullOrWhiteSpace(incoming) || incoming.Length > MaxLength
                ? Guid.NewGuid().ToString("N")
                : incoming;

            context.Request.Headers[AppConstants.CorrelationId] = correlationId;
            context.Response.OnStarting(() =>
            {
                context.Response.Headers[AppConstants.CorrelationId] = correlationId;
                return Task.CompletedTask;
            });

            using (LogContext.PushProperty("CorrelationId", correlationId))
            {
                await next(context);
            }
        });
}
