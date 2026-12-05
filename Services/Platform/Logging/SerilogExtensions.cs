using Microsoft.AspNetCore.Builder;
using Microsoft.AspNetCore.Hosting;
using Microsoft.Extensions.Configuration;
using Microsoft.Extensions.Hosting;
using Serilog;
using Serilog.Events;

namespace BuildingBlocks.Logging;

public static class SerilogExtensions
{
    /// <summary>
    /// Uses Serilog for all logging. Configured from the standard "Serilog" section when present; otherwise
    /// Information level (Debug in Development) to the console. Always enriched from LogContext.
    /// </summary>
    public static WebApplicationBuilder AddCustomSerilog(this WebApplicationBuilder builder, IWebHostEnvironment env)
    {
        builder.Host.UseSerilog((context, services, logger) =>
        {
            logger.ReadFrom.Services(services)
                .Enrich.FromLogContext()
                .Enrich.WithProperty("Application", env.ApplicationName);

            if (context.Configuration.GetSection("Serilog").Exists())
            {
                logger.ReadFrom.Configuration(context.Configuration);
                return;
            }

            logger.MinimumLevel.Is(env.IsDevelopment() ? LogEventLevel.Debug : LogEventLevel.Information)
                .MinimumLevel.Override("Microsoft", LogEventLevel.Warning)
                .MinimumLevel.Override("Microsoft.Hosting.Lifetime", LogEventLevel.Information)
                .WriteTo.Console(outputTemplate:
                    "[{Timestamp:HH:mm:ss} {Level:u3}] {SourceContext}{CorrelationId:l} {Message:lj}{NewLine}{Exception}");
        });
        return builder;
    }
}
