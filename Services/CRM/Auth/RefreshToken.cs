namespace CRM.Auth
{
    /// <summary>
    /// A refresh token (table auth.RefreshTokens). Only the SHA-256 hash of the token is stored; the token itself is
    /// handed to the client once. Each refresh rotates it: the presented token is revoked and replaced by a new one
    /// in the same session (<see cref="SessionId"/>, one per sign-in). Presenting an already rotated token again means
    /// it was copied, so the whole session is revoked.
    /// </summary>
    public class RefreshToken
    {
        public Guid Id { get; set; }

        public string UserId { get; set; } = string.Empty;

        /// <summary>SHA-256 of the token, hex. Unique.</summary>
        public string TokenHash { get; set; } = string.Empty;

        /// <summary>Every token of one sign-in shares this id; revoking the session revokes them all.</summary>
        public Guid SessionId { get; set; }

        public DateTime CreatedAt { get; set; }

        /// <summary>When this token stops working (sliding: each rotation gives a new one, up to the session's end).</summary>
        public DateTime ExpiresAt { get; set; }

        /// <summary>Absolute end of the session: no rotation extends past it, so the user signs in again.</summary>
        public DateTime SessionExpiresAt { get; set; }

        public DateTime? RevokedAt { get; set; }

        /// <summary>Why it was revoked: Rotated, Logout, ReuseDetected, UserUnavailable, PasswordReset.</summary>
        public string? RevokedReason { get; set; }

        /// <summary>The token that replaced this one on rotation.</summary>
        public Guid? ReplacedById { get; set; }

        /// <summary>Client IP at issue time, for the audit trail.</summary>
        public string? CreatedByIp { get; set; }

        public AppUser? User { get; set; }
    }

    public static class RefreshTokenRevokeReasons
    {
        public const string Rotated = "Rotated";
        public const string Logout = "Logout";
        public const string ReuseDetected = "ReuseDetected";
        public const string UserUnavailable = "UserUnavailable";
        public const string PasswordReset = "PasswordReset";
    }
}
