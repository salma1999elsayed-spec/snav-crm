using Microsoft.AspNetCore.Identity;
using Microsoft.AspNetCore.Identity.EntityFrameworkCore;
using Microsoft.EntityFrameworkCore;
using Microsoft.EntityFrameworkCore.Design;

namespace CRM.Auth
{
    /// <summary>
    /// ASP.NET Core Identity's tables, in their own "auth" schema of the service database, with their own migrations
    /// (Auth/Migrations) and history table (auth.__EFMigrationsHistory). Not tenant-filtered: sign-in looks a user up
    /// before any tenant is known; the user's tenant is a column.
    /// </summary>
    public class AuthDbContext : IdentityDbContext<AppUser, IdentityRole, string>
    {
        public const string Schema = "auth";

        public AuthDbContext(DbContextOptions<AuthDbContext> options) : base(options)
        {
        }

        public DbSet<RefreshToken> RefreshTokens => Set<RefreshToken>();

        public DbSet<CRM.Auth.ApiKeys.ApiKey> ApiKeys => Set<CRM.Auth.ApiKeys.ApiKey>();

        public DbSet<CRM.Webhooks.WebhookEndpoint> WebhookEndpoints => Set<CRM.Webhooks.WebhookEndpoint>();

        protected override void OnConfiguring(DbContextOptionsBuilder optionsBuilder)
        {
            base.OnConfiguring(optionsBuilder);
            optionsBuilder.UseSqlServer(sql => sql.MigrationsHistoryTable("__EFMigrationsHistory", Schema));
        }

        protected override void OnModelCreating(ModelBuilder builder)
        {
            base.OnModelCreating(builder);
            builder.HasDefaultSchema(Schema);

            builder.Entity<AppUser>(user =>
            {
                user.ToTable("Users");
                user.Property(u => u.TenantId).IsRequired().HasMaxLength(250);
                user.HasIndex(u => u.TenantId);
                user.Property(u => u.UserType).HasConversion<string>().HasMaxLength(32).IsRequired();
                user.Property(u => u.DisplayName).HasMaxLength(200);
                user.HasIndex(u => u.ContactId);
            });
            builder.Entity<IdentityRole>().ToTable("Roles");
            builder.Entity<IdentityRoleClaim<string>>().ToTable("RoleClaims");
            builder.Entity<IdentityUserRole<string>>().ToTable("UserRoles");
            builder.Entity<IdentityUserClaim<string>>().ToTable("UserClaims");
            builder.Entity<IdentityUserLogin<string>>().ToTable("UserLogins");
            builder.Entity<IdentityUserToken<string>>().ToTable("UserTokens");

            builder.Entity<RefreshToken>(token =>
            {
                token.ToTable("RefreshTokens");
                token.HasKey(t => t.Id);
                token.Property(t => t.TokenHash).IsRequired().HasMaxLength(64).IsFixedLength();
                token.HasIndex(t => t.TokenHash).IsUnique();
                token.HasIndex(t => t.SessionId);
                token.HasIndex(t => t.UserId);
                token.Property(t => t.UserId).IsRequired().HasMaxLength(450);
                token.Property(t => t.RevokedReason).HasMaxLength(32);
                token.Property(t => t.CreatedByIp).HasMaxLength(64);
                token.HasOne(t => t.User).WithMany().HasForeignKey(t => t.UserId).OnDelete(DeleteBehavior.Cascade);
            });

            builder.Entity<CRM.Auth.ApiKeys.ApiKey>(key =>
            {
                key.ToTable("ApiKeys");
                key.HasKey(k => k.Id);
                key.Property(k => k.TenantId).IsRequired().HasMaxLength(250);
                key.HasIndex(k => k.TenantId);
                key.Property(k => k.Name).IsRequired().HasMaxLength(100);
                key.Property(k => k.Prefix).IsRequired().HasMaxLength(20);
                key.HasIndex(k => k.Prefix).IsUnique();
                key.Property(k => k.KeyHash).IsRequired().HasMaxLength(64).IsFixedLength();
                key.Property(k => k.Scopes).IsRequired().HasMaxLength(500);
                key.Property(k => k.AllowedOrigins).IsRequired().HasMaxLength(2000);
                key.Property(k => k.OwnerUserId).IsRequired().HasMaxLength(450);
                key.Property(k => k.CreatedByUserId).IsRequired().HasMaxLength(450);
                key.Property(k => k.RevokedByUserId).HasMaxLength(450);
                key.Ignore(k => k.ScopeList);
                key.Ignore(k => k.OriginList);
            });

            builder.Entity<CRM.Webhooks.WebhookEndpoint>(endpoint =>
            {
                endpoint.ToTable("WebhookEndpoints");
                endpoint.HasKey(e => e.Id);
                endpoint.Property(e => e.Id).ValueGeneratedNever();
                endpoint.Property(e => e.TenantId).IsRequired().HasMaxLength(250);
                endpoint.HasIndex(e => e.TenantId);
                endpoint.Property(e => e.Name).IsRequired().HasMaxLength(100);
                endpoint.Property(e => e.Provider).IsRequired().HasMaxLength(32);
                endpoint.Property(e => e.ProtectedSecret).IsRequired().HasMaxLength(1000);
                endpoint.Property(e => e.SecretHint).IsRequired().HasMaxLength(16);
                endpoint.Property(e => e.CreatedByUserId).IsRequired().HasMaxLength(450);
                endpoint.Property(e => e.RevokedByUserId).HasMaxLength(450);
            });
        }
    }

    /// <summary>Lets <c>dotnet ef ... --context AuthDbContext</c> create the context from appsettings, as for ApplicationDbContext.</summary>
    public class AuthDbContextDesignTimeFactory
        : BuildingBlocks.EFCore.Design.AbstractDesignTimeDbContextFactory<AuthDbContext>, IDesignTimeDbContextFactory<AuthDbContext>;
}
