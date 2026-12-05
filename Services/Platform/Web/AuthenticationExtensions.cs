using Microsoft.AspNetCore.Authentication.JwtBearer;
using Microsoft.Extensions.Configuration;
using Microsoft.Extensions.DependencyInjection;
using Microsoft.Extensions.Options;
using Microsoft.IdentityModel.Tokens;

namespace BuildingBlocks.Web;

/// <summary>Settings of the tokens this service issues and accepts, bound from the "Authentication" section.</summary>
public sealed class JwtAuthenticationOptions
{
    public const string SectionName = "Authentication";

    /// <summary>The "iss" of issued tokens; validated on every request.</summary>
    public string Issuer { get; set; } = "mycrm";

    /// <summary>The "aud" of issued tokens; validated on every request.</summary>
    public string Audience { get; set; } = "mycrm-api";

    /// <summary>Lifetime of an access token, in minutes.</summary>
    public int AccessTokenMinutes { get; set; } = 15;

    /// <summary>
    /// The RSA private key (PEM) that signs tokens. Required outside Development; there it comes from a secret
    /// store or user-secrets, never from appsettings. Development generates one when it is empty (see <see cref="JwtSigningKey"/>).
    /// </summary>
    public string? SigningKey { get; set; }
}

/// <summary>The claim names of the tokens this service issues.</summary>
public static class AppClaims
{
    public const string Subject = "sub";
    public const string TenantId = "tid";
    public const string UserType = "utype";
    public const string Email = "email";
    public const string Name = "name";
    public const string Role = "role";
}

public static class AuthenticationExtensions
{
    /// <summary>
    /// Registers JWT bearer authentication for the tokens this service issues itself (<see cref="IJwtTokenIssuer"/>):
    /// issuer, audience, lifetime and the RSA signature are validated; claim names are kept as issued ("sub", "tid",
    /// "role"...). Nothing requires authentication yet: endpoints without [Authorize] still accept anonymous callers,
    /// and a request with an invalid token simply runs as anonymous.
    /// </summary>
    public static IServiceCollection AddCustomJwtAuthentication(this IServiceCollection services, IConfiguration configuration)
    {
        services.AddOptions<JwtAuthenticationOptions>()
            .Bind(configuration.GetSection(JwtAuthenticationOptions.SectionName))
            .Validate(o => !string.IsNullOrWhiteSpace(o.Issuer) && !string.IsNullOrWhiteSpace(o.Audience),
                $"{JwtAuthenticationOptions.SectionName}:Issuer and :Audience are required.")
            .Validate(o => o.AccessTokenMinutes is > 0 and <= 24 * 60,
                $"{JwtAuthenticationOptions.SectionName}:AccessTokenMinutes must be between 1 and 1440.")
            .ValidateOnStart();
        services.AddSingleton<JwtSigningKey>();
        services.AddSingleton<IJwtTokenIssuer, JwtTokenIssuer>();

        services.AddAuthentication(JwtBearerDefaults.AuthenticationScheme).AddJwtBearer();
        services.AddOptions<JwtBearerOptions>(JwtBearerDefaults.AuthenticationScheme)
            .Configure<JwtSigningKey, IOptions<JwtAuthenticationOptions>>((options, key, settings) =>
            {
                options.MapInboundClaims = false;
                options.TokenValidationParameters = new TokenValidationParameters
                {
                    ValidIssuer = settings.Value.Issuer,
                    ValidAudience = settings.Value.Audience,
                    IssuerSigningKey = key.SecurityKey,
                    ValidateIssuer = true,
                    ValidateAudience = true,
                    ValidateIssuerSigningKey = true,
                    ValidateLifetime = true,
                    ClockSkew = TimeSpan.FromMinutes(1),
                    NameClaimType = AppClaims.Name,
                    RoleClaimType = AppClaims.Role,
                };
            });
        services.AddAuthorization();
        return services;
    }
}
