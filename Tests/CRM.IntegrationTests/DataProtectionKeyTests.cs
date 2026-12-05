using System.Security.Cryptography;
using System.Security.Cryptography.X509Certificates;
using Microsoft.AspNetCore.DataProtection;
using Microsoft.AspNetCore.DataProtection.KeyManagement;
using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.DependencyInjection;

namespace MyCrm.IntegrationTests;

/// <summary>The API with DataProtection:CertificatePath set: the keys it creates are stored encrypted.</summary>
public sealed class CertificateKeysApiFactory : CrmApiFactory
{
    public CertificateKeysApiFactory(string certificatePath, string password)
    {
        ExtraSettings = new Dictionary<string, string>
        {
            ["DataProtection__CertificatePath"] = certificatePath,
            ["DataProtection__CertificatePassword"] = password,
        };
    }

    protected override IReadOnlyDictionary<string, string> ExtraSettings { get; }
}

/// <summary>
/// Omnichannel step A8: the data protection key ring is kept in the database (CRM.DataProtectionKeys), so what one
/// running API protects (channel credentials, webhook secrets) another one, started later, can read.
/// </summary>
public sealed class DataProtectionKeyTests
{
    private const string Purpose = "MyCrm.IntegrationTests.DataProtection";

    [Fact]
    public async Task Keys_are_kept_in_the_database_and_a_new_host_reads_what_an_old_one_protected()
    {
        string protectedValue;
        HashSet<Guid> keysOfFirst;
        using (var first = new CrmApiFactory())
        {
            protectedValue = first.Services.GetRequiredService<IDataProtectionProvider>().CreateProtector(Purpose).Protect("whatsapp-token-1234");
            keysOfFirst = first.Services.GetRequiredService<IKeyManager>().GetAllKeys().Select(k => k.KeyId).ToHashSet();
            var stored = await first.WithDb(db => db.DataProtectionKeys.AsNoTracking().Select(k => k.FriendlyName).ToListAsync());
            Assert.NotEmpty(keysOfFirst);
            Assert.All(keysOfFirst, id => Assert.Contains($"key-{id}", stored)); // every key of the ring is a row
        }

        using var second = new CrmApiFactory(); // a restart: nothing in memory, the same database
        Assert.Equal("whatsapp-token-1234", second.Services.GetRequiredService<IDataProtectionProvider>().CreateProtector(Purpose).Unprotect(protectedValue));
        Assert.Superset(keysOfFirst, second.Services.GetRequiredService<IKeyManager>().GetAllKeys().Select(k => k.KeyId).ToHashSet());
    }

    [Fact]
    public async Task With_a_certificate_new_keys_are_stored_encrypted()
    {
        var password = Convert.ToHexString(RandomNumberGenerator.GetBytes(12));
        var path = Path.Combine(Path.GetTempPath(), $"mycrm-dp-{Guid.NewGuid():N}.pfx");
        using (var rsa = RSA.Create(2048))
        {
            var request = new CertificateRequest("CN=MyCRM data protection test", rsa, HashAlgorithmName.SHA256, RSASignaturePadding.Pkcs1);
            using var certificate = request.CreateSelfSigned(DateTimeOffset.UtcNow.AddDays(-1), DateTimeOffset.UtcNow.AddDays(30));
            File.WriteAllBytes(path, certificate.Export(X509ContentType.Pfx, password));
        }
        Guid? keyId = null;
        try
        {
            using var api = new CertificateKeysApiFactory(path, password);
            // Activated far in the future, so no other host ever makes it its default key while the row exists.
            var key = api.Services.GetRequiredService<IKeyManager>().CreateNewKey(DateTimeOffset.UtcNow.AddYears(5), DateTimeOffset.UtcNow.AddYears(6));
            keyId = key.KeyId;
            var xml = await api.WithDb(db => db.DataProtectionKeys.AsNoTracking().Where(k => k.FriendlyName == $"key-{key.KeyId}").Select(k => k.Xml).SingleAsync());
            Assert.Contains("encryptedSecret", xml);
            Assert.Contains("EncryptedXmlDecryptor", xml);
            Assert.DoesNotContain("<value>", xml); // the master key is not in plain text
            Assert.NotNull(key.Descriptor); // and the host can decrypt it with the certificate
        }
        finally
        {
            if (keyId is { } id)
            {
                using var cleanup = new CrmApiFactory();
                await cleanup.WithDb(db => db.DataProtectionKeys.Where(k => k.FriendlyName == $"key-{id}").ExecuteDeleteAsync());
            }
            File.Delete(path);
        }
    }
}
