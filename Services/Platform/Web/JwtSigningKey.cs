using System.Security.Cryptography;
using Microsoft.Extensions.Hosting;
using Microsoft.Extensions.Logging;
using Microsoft.Extensions.Options;
using Microsoft.IdentityModel.Tokens;

namespace BuildingBlocks.Web;

/// <summary>
/// The RSA key that signs and validates access tokens, with a key id ("kid") so keys can rotate later.
/// </summary>
/// <remarks>
/// Comes from <c>Authentication:SigningKey</c> (PEM) when set. When it is empty: in Development a key is generated
/// once and kept outside the repository (<c>%LOCALAPPDATA%/MyCRM/dev-jwt-signing-key.pem</c>), so tokens survive a
/// restart; in any other environment startup fails.
/// </remarks>
public sealed class JwtSigningKey
{
    public const string DevKeyFileName = "dev-jwt-signing-key.pem";

    public JwtSigningKey(IOptions<JwtAuthenticationOptions> options, IHostEnvironment environment, ILogger<JwtSigningKey> logger)
    {
        var rsa = RSA.Create();
        var pem = options.Value.SigningKey;
        if (!string.IsNullOrWhiteSpace(pem))
        {
            rsa.ImportFromPem(pem);
        }
        else if (environment.IsDevelopment())
        {
            var path = DevKeyPath();
            if (File.Exists(path))
            {
                rsa.ImportFromPem(File.ReadAllText(path));
            }
            else
            {
                rsa.KeySize = 2048;
                Directory.CreateDirectory(Path.GetDirectoryName(path)!);
                File.WriteAllText(path, rsa.ExportRSAPrivateKeyPem());
                logger.LogInformation("Generated a Development JWT signing key at {Path}", path);
            }
        }
        else
        {
            throw new InvalidOperationException(
                $"{JwtAuthenticationOptions.SectionName}:SigningKey (an RSA private key in PEM) is required outside Development.");
        }

        var keyId = Base64UrlEncoder.Encode(SHA256.HashData(rsa.ExportSubjectPublicKeyInfo()))[..16];
        SecurityKey = new RsaSecurityKey(rsa) { KeyId = keyId };
        SigningCredentials = new SigningCredentials(SecurityKey, SecurityAlgorithms.RsaSha256);
    }

    public RsaSecurityKey SecurityKey { get; }

    public SigningCredentials SigningCredentials { get; }

    public static string DevKeyPath() =>
        Path.Combine(Environment.GetFolderPath(Environment.SpecialFolder.LocalApplicationData), "MyCRM", DevKeyFileName);
}
