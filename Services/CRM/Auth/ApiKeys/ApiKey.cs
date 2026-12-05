using System.Security.Cryptography;
using System.Text;
using BuildingBlocks.Tenancy;
using Microsoft.AspNetCore.Identity;
using Microsoft.EntityFrameworkCore;

namespace CRM.Auth.ApiKeys
{
    /// <summary>
    /// An API key (table auth.ApiKeys) for a system or a web form of one tenant. The key is shown once, when it is
    /// created; only its public <see cref="Prefix"/> and the SHA-256 hash of the whole key are kept.
    /// </summary>
    public class ApiKey
    {
        public Guid Id { get; set; }

        public string TenantId { get; set; } = string.Empty;

        public string Name { get; set; } = string.Empty;

        /// <summary>"mcrm_" + 10 hex characters: the part of the key shown in lists and logs, and the lookup key.</summary>
        public string Prefix { get; set; } = string.Empty;

        /// <summary>SHA-256 of the whole key, hex.</summary>
        public string KeyHash { get; set; } = string.Empty;

        /// <summary>Space-separated, from <see cref="ApiKeyScopes.All"/>.</summary>
        public string Scopes { get; set; } = string.Empty;

        /// <summary>Space-separated origins ("https://shop.example.com"). Empty: any origin (server-to-server).</summary>
        public string AllowedOrigins { get; set; } = string.Empty;

        /// <summary>Requests per minute this key may make.</summary>
        public int RateLimitPerMinute { get; set; }

        /// <summary>The user who owns what the key creates (web-to-lead leads).</summary>
        public string OwnerUserId { get; set; } = string.Empty;

        public string CreatedByUserId { get; set; } = string.Empty;

        public DateTime CreatedAt { get; set; }

        public DateTime? ExpiresAt { get; set; }

        public DateTime? RevokedAt { get; set; }

        public string? RevokedByUserId { get; set; }

        public DateTime? LastUsedAt { get; set; }

        public IReadOnlyList<string> ScopeList => Split(Scopes);

        public IReadOnlyList<string> OriginList => Split(AllowedOrigins);

        public bool IsUsable(DateTime now) => RevokedAt is null && (ExpiresAt is null || ExpiresAt > now);

        private static IReadOnlyList<string> Split(string value) =>
            value.Split(' ', StringSplitOptions.RemoveEmptyEntries | StringSplitOptions.TrimEntries);
    }

    /// <summary>What an API key may do. Each scope is also an authorization policy: <see cref="ApiKeyScopes.Policy"/>.</summary>
    public static class ApiKeyScopes
    {
        /// <summary>Create leads through the web-to-lead endpoint.</summary>
        public const string LeadsCreate = "leads:create";

        public static readonly IReadOnlyList<string> All = new[] { LeadsCreate };

        public static string Policy(string scope) => $"ApiKey:{scope}";
    }

    public sealed record CreateApiKeyRequest(string? Name, string[]? Scopes, string[]? AllowedOrigins, int? ExpiresInDays,
        int? RateLimitPerMinute, string? LeadOwnerUserId);

    public sealed record ApiKeyView(Guid Id, string Name, string Prefix, IReadOnlyList<string> Scopes, IReadOnlyList<string> AllowedOrigins,
        int RateLimitPerMinute, string OwnerUserId, string CreatedByUserId, DateTime CreatedAt, DateTime? ExpiresAt,
        DateTime? RevokedAt, DateTime? LastUsedAt, string Status)
    {
        public static ApiKeyView Of(ApiKey key, DateTime now) => new(key.Id, key.Name, key.Prefix, key.ScopeList, key.OriginList,
            key.RateLimitPerMinute, key.OwnerUserId, key.CreatedByUserId, key.CreatedAt, key.ExpiresAt, key.RevokedAt, key.LastUsedAt,
            key.RevokedAt is not null ? "Revoked" : key.ExpiresAt <= now ? "Expired" : "Active");
    }

    /// <summary>A new key: its details and, this once, the key itself.</summary>
    public sealed record CreatedApiKey(ApiKeyView ApiKey, string Key);

    /// <summary>Creating, listing and revoking a tenant's API keys; generating, hashing and checking keys.</summary>
    public sealed class ApiKeyService
    {
        public const string KeyPrefix = "mcrm_";
        public const int DefaultExpiresInDays = 365;
        public const int MaxExpiresInDays = 730;
        public const int DefaultRateLimitPerMinute = 60;
        public const int MaxRateLimitPerMinute = 6000;

        private readonly AuthDbContext _db;
        private readonly UserManager<AppUser> _users;

        public ApiKeyService(AuthDbContext db, UserManager<AppUser> users)
        {
            _db = db;
            _users = users;
        }

        /// <summary>Validation errors (field → messages), or the new key.</summary>
        public async System.Threading.Tasks.Task<(IDictionary<string, string[]>? Errors, CreatedApiKey? Created)> CreateAsync(
            string tenantId, string callerUserId, CreateApiKeyRequest request, CancellationToken ct)
        {
            var errors = new Dictionary<string, string[]>();
            var name = request.Name?.Trim() ?? string.Empty;
            if (name.Length is 0 or > 100) errors["name"] = new[] { "A name is required (at most 100 characters)." };

            var scopes = (request.Scopes ?? Array.Empty<string>()).Select(s => s.Trim()).Where(s => s.Length > 0).Distinct().ToList();
            if (scopes.Count == 0 || scopes.Any(s => !ApiKeyScopes.All.Contains(s)))
            {
                errors["scopes"] = new[] { $"One or more of: {string.Join(", ", ApiKeyScopes.All)}." };
            }

            var origins = new List<string>();
            foreach (var origin in request.AllowedOrigins ?? Array.Empty<string>())
            {
                if (NormalizeOrigin(origin) is { } normalized) origins.Add(normalized);
                else errors["allowedOrigins"] = new[] { $"'{origin}' is not an origin like https://www.example.com (no path)." };
            }

            var days = request.ExpiresInDays ?? DefaultExpiresInDays;
            if (days is < 1 or > MaxExpiresInDays) errors["expiresInDays"] = new[] { $"Between 1 and {MaxExpiresInDays} days." };
            var rpm = request.RateLimitPerMinute ?? DefaultRateLimitPerMinute;
            if (rpm is < 1 or > MaxRateLimitPerMinute) errors["rateLimitPerMinute"] = new[] { $"Between 1 and {MaxRateLimitPerMinute}." };

            var owner = string.IsNullOrWhiteSpace(request.LeadOwnerUserId) ? callerUserId : request.LeadOwnerUserId.Trim();
            var ownerUser = await _users.FindByIdAsync(owner);
            if (ownerUser is null || ownerUser.TenantId != tenantId || ownerUser.UserType != UserType.InternalStaff)
            {
                errors["leadOwnerUserId"] = new[] { "The owner must be a staff user of this workspace." };
            }
            if (errors.Count > 0) return (errors, null);

            var now = DateTime.UtcNow;
            var (key, prefix) = Generate();
            var entity = new ApiKey
            {
                Id = Guid.NewGuid(),
                TenantId = tenantId,
                Name = name,
                Prefix = prefix,
                KeyHash = Hash(key),
                Scopes = string.Join(' ', scopes),
                AllowedOrigins = string.Join(' ', origins.Distinct()),
                RateLimitPerMinute = rpm,
                OwnerUserId = owner,
                CreatedByUserId = callerUserId,
                CreatedAt = now,
                ExpiresAt = now.AddDays(days),
            };
            _db.ApiKeys.Add(entity);
            await _db.SaveChangesAsync(ct);
            return (null, new CreatedApiKey(ApiKeyView.Of(entity, now), key));
        }

        public async System.Threading.Tasks.Task<IReadOnlyList<ApiKeyView>> ListAsync(string tenantId, CancellationToken ct)
        {
            var now = DateTime.UtcNow;
            var keys = await _db.ApiKeys.AsNoTracking().Where(k => k.TenantId == tenantId).OrderByDescending(k => k.CreatedAt).ToListAsync(ct);
            return keys.Select(k => ApiKeyView.Of(k, now)).ToList();
        }

        /// <summary>False when the tenant has no such key. Revoking twice is harmless.</summary>
        public async System.Threading.Tasks.Task<bool> RevokeAsync(string tenantId, Guid id, string callerUserId, CancellationToken ct)
        {
            var key = await _db.ApiKeys.FirstOrDefaultAsync(k => k.Id == id && k.TenantId == tenantId, ct);
            if (key is null) return false;
            if (key.RevokedAt is null)
            {
                key.RevokedAt = DateTime.UtcNow;
                key.RevokedByUserId = callerUserId;
                await _db.SaveChangesAsync(ct);
            }
            return true;
        }

        /// <summary>A new key, "mcrm_" + 10 hex + "_" + 43 base64url characters (256 random bits), and its prefix.</summary>
        public static (string Key, string Prefix) Generate()
        {
            var prefix = KeyPrefix + Convert.ToHexString(RandomNumberGenerator.GetBytes(5)).ToLowerInvariant();
            var secret = Microsoft.IdentityModel.Tokens.Base64UrlEncoder.Encode(RandomNumberGenerator.GetBytes(32));
            return ($"{prefix}_{secret}", prefix);
        }

        /// <summary>The prefix of a well-formed key, or null.</summary>
        public static string? PrefixOf(string? key)
        {
            if (string.IsNullOrWhiteSpace(key) || key.Length > 100 || !key.StartsWith(KeyPrefix, StringComparison.Ordinal)) return null;
            var parts = key.Split('_', 3);
            return parts.Length == 3 && parts[1].Length == 10 && parts[2].Length >= 32 ? $"{parts[0]}_{parts[1]}" : null;
        }

        public static string Hash(string key) => Convert.ToHexString(SHA256.HashData(Encoding.UTF8.GetBytes(key)));

        /// <summary>Compares in constant time, so the comparison does not reveal how much of a hash matched.</summary>
        public static bool Matches(ApiKey key, string presented) =>
            CryptographicOperations.FixedTimeEquals(Encoding.ASCII.GetBytes(key.KeyHash), Encoding.ASCII.GetBytes(Hash(presented)));

        /// <summary>"https://Shop.Example.com/" → "https://shop.example.com"; null for anything that is not an http(s) origin.</summary>
        public static string? NormalizeOrigin(string? value)
        {
            if (!Uri.TryCreate(value?.Trim(), UriKind.Absolute, out var uri) || uri.Scheme is not ("http" or "https")) return null;
            if (uri.AbsolutePath != "/" || !string.IsNullOrEmpty(uri.Query) || !string.IsNullOrEmpty(uri.Fragment) || !string.IsNullOrEmpty(uri.UserInfo)) return null;
            return uri.GetLeftPart(UriPartial.Authority).ToLowerInvariant();
        }
    }
}
