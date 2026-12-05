using System.Security.Cryptography.X509Certificates;
using Microsoft.AspNetCore.DataProtection;

namespace CRM.Data
{
    /// <summary>The "DataProtection" section.</summary>
    public sealed class CrmDataProtectionOptions
    {
        public const string SectionName = "DataProtection";

        /// <summary>
        /// Isolates this app's protected values. Fixed (not the default content-root path), so every instance and every
        /// deployment of the API reads what the others wrote.
        /// </summary>
        public string ApplicationName { get; set; } = "MyCRM";

        /// <summary>A PFX file whose certificate encrypts the stored keys (recommended outside Development).</summary>
        public string? CertificatePath { get; set; }

        public string? CertificatePassword { get; set; }
    }

    /// <summary>
    /// ASP.NET Core data protection (channel credentials, webhook secrets, Identity tokens) with its key ring in the
    /// database (CRM.DataProtectionKeys, through <see cref="ApplicationDbContext"/>), so protected values survive
    /// restarts, redeploys and several instances. With <see cref="CrmDataProtectionOptions.CertificatePath"/> the keys
    /// are stored encrypted with that certificate; without it they are stored as plain XML (a warning outside Development).
    /// </summary>
    public static class CrmDataProtection
    {
        public static IServiceCollection AddCrmDataProtection(this IServiceCollection services, IConfiguration configuration)
        {
            var options = configuration.GetSection(CrmDataProtectionOptions.SectionName).Get<CrmDataProtectionOptions>() ?? new();
            if (string.IsNullOrWhiteSpace(options.ApplicationName))
            {
                throw new InvalidOperationException($"{CrmDataProtectionOptions.SectionName}:ApplicationName must not be empty.");
            }
            var builder = services.AddDataProtection()
                .SetApplicationName(options.ApplicationName.Trim())
                .PersistKeysToDbContext<ApplicationDbContext>();
            if (LoadCertificate(options) is { } certificate)
            {
                builder.ProtectKeysWithCertificate(certificate).UnprotectKeysWithAnyCertificate(certificate);
            }
            return services;
        }

        /// <summary>Outside Development, says so at startup when the stored keys are not encrypted.</summary>
        public static void WarnIfKeysUnencrypted(WebApplication app)
        {
            var options = app.Configuration.GetSection(CrmDataProtectionOptions.SectionName).Get<CrmDataProtectionOptions>() ?? new();
            if (!app.Environment.IsDevelopment() && string.IsNullOrWhiteSpace(options.CertificatePath))
            {
                app.Logger.LogWarning("Data protection keys are stored in the database unencrypted: set {Section}:CertificatePath "
                                      + "(and CertificatePassword) to encrypt them.", CrmDataProtectionOptions.SectionName);
            }
        }

        private static X509Certificate2? LoadCertificate(CrmDataProtectionOptions options)
        {
            if (string.IsNullOrWhiteSpace(options.CertificatePath)) return null;
            if (!File.Exists(options.CertificatePath))
            {
                throw new InvalidOperationException($"{CrmDataProtectionOptions.SectionName}:CertificatePath does not name a file.");
            }
            var certificate = new X509Certificate2(options.CertificatePath, options.CertificatePassword, X509KeyStorageFlags.EphemeralKeySet);
            if (!certificate.HasPrivateKey)
            {
                throw new InvalidOperationException($"{CrmDataProtectionOptions.SectionName}:CertificatePath must hold the private key (a PFX).");
            }
            return certificate;
        }
    }
}
