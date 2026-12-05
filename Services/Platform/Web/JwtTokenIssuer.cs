using Microsoft.Extensions.Options;
using Microsoft.IdentityModel.JsonWebTokens;
using Microsoft.IdentityModel.Tokens;

namespace BuildingBlocks.Web;

/// <summary>Who an access token is for. <paramref name="UserType"/> is the user type's name (InternalStaff, ...).</summary>
public sealed record TokenSubject(string UserId, string TenantId, string UserType, string? Email, string? Name,
    IReadOnlyCollection<string> Roles);

public sealed record IssuedToken(string AccessToken, DateTime ExpiresAtUtc);

/// <summary>Issues the signed access tokens that <see cref="AuthenticationExtensions.AddCustomJwtAuthentication"/> accepts.</summary>
public interface IJwtTokenIssuer
{
    IssuedToken Issue(TokenSubject subject);
}

public sealed class JwtTokenIssuer : IJwtTokenIssuer
{
    private static readonly JsonWebTokenHandler Handler = new();

    private readonly JwtSigningKey _key;
    private readonly JwtAuthenticationOptions _options;

    public JwtTokenIssuer(JwtSigningKey key, IOptions<JwtAuthenticationOptions> options)
    {
        _key = key;
        _options = options.Value;
    }

    public IssuedToken Issue(TokenSubject subject)
    {
        ArgumentNullException.ThrowIfNull(subject);
        ArgumentException.ThrowIfNullOrWhiteSpace(subject.UserId);
        ArgumentException.ThrowIfNullOrWhiteSpace(subject.TenantId);

        var now = DateTime.UtcNow;
        var expires = now.AddMinutes(_options.AccessTokenMinutes);
        var claims = new Dictionary<string, object>
        {
            [AppClaims.Subject] = subject.UserId,
            [AppClaims.TenantId] = subject.TenantId,
            [AppClaims.UserType] = subject.UserType,
            [JwtRegisteredClaimNames.Jti] = Guid.NewGuid().ToString("N"),
        };
        if (!string.IsNullOrWhiteSpace(subject.Email))
        {
            claims[AppClaims.Email] = subject.Email;
        }
        if (!string.IsNullOrWhiteSpace(subject.Name))
        {
            claims[AppClaims.Name] = subject.Name;
        }
        if (subject.Roles.Count > 0)
        {
            claims[AppClaims.Role] = subject.Roles.ToList();
        }

        var token = Handler.CreateToken(new SecurityTokenDescriptor
        {
            Issuer = _options.Issuer,
            Audience = _options.Audience,
            IssuedAt = now,
            NotBefore = now,
            Expires = expires,
            Claims = claims,
            SigningCredentials = _key.SigningCredentials,
        });
        return new IssuedToken(token, expires);
    }
}
