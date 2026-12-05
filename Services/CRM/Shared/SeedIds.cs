using System.Security.Cryptography;
using System.Text;

namespace CRM.Shared
{
    /// <summary>
    /// Ids for seeded rows: deterministic per tenant (the same tenant always gets the same id for the same row, in
    /// every environment and on every run) and different between tenants, because Id is unique across the whole
    /// database. A name-based UUID (RFC 4122 version 5) of "tenant/kind/key".
    /// </summary>
    /// <remarks>
    /// Code must still find seeded rows by name or code, not by these ids: rows seeded before this existed, or
    /// added by hand, have other ids.
    /// </remarks>
    public static class SeedIds
    {
        /// <summary>The namespace of MyCRM's seed ids (a fixed random UUID).</summary>
        private static readonly Guid Namespace = Guid.Parse("6f0b9a7e-2c41-4d0e-9a53-8e1f4b27c3d5");

        /// <param name="tenantId">The tenant the row belongs to.</param>
        /// <param name="kind">The entity, e.g. "OpportunityState".</param>
        /// <param name="key">What identifies the row within the tenant, e.g. its code or name.</param>
        public static Guid For(string tenantId, string kind, string key)
        {
            ArgumentException.ThrowIfNullOrWhiteSpace(tenantId);
            ArgumentException.ThrowIfNullOrWhiteSpace(kind);
            ArgumentNullException.ThrowIfNull(key);

            var name = Encoding.UTF8.GetBytes($"{tenantId.Trim().ToLowerInvariant()}/{kind}/{key.Trim().ToLowerInvariant()}");
            var ns = ToNetworkOrder(Namespace.ToByteArray());
            var hash = SHA1.HashData(ns.Concat(name).ToArray());

            var bytes = hash[..16];
            bytes[6] = (byte)((bytes[6] & 0x0F) | 0x50); // version 5
            bytes[8] = (byte)((bytes[8] & 0x3F) | 0x80); // RFC 4122 variant
            return new Guid(ToNetworkOrder(bytes));
        }

        /// <summary>
        /// Gives each row a seed id from <paramref name="key"/> (only rows still without an id). Returns the rows, for
        /// AddRange.
        /// </summary>
        public static IReadOnlyList<T> Assign<T>(string tenantId, IEnumerable<T> rows, Func<T, string?> key)
            where T : BuildingBlocks.Core.Model.Aggregate<Guid>
        {
            var list = rows.ToList();
            foreach (var row in list.Where(r => r.Id == Guid.Empty))
            {
                row.Id = For(tenantId, typeof(T).Name, key(row) ?? string.Empty);
            }
            return list;
        }

        /// <summary>The tenant the context is working for; seeding without one is a bug.</summary>
        public static string TenantOf(CRM.Data.ApplicationDbContext context) =>
            context.CurrentTenantId is { Length: > 0 } tenant
                ? tenant
                : throw new InvalidOperationException("Seeding needs a tenant (run it inside ITenantScope).");

        // System.Guid stores its first three fields little-endian; RFC 4122 hashes and lays out the bytes big-endian.
        private static byte[] ToNetworkOrder(byte[] guid)
        {
            var b = (byte[])guid.Clone();
            (b[0], b[3]) = (b[3], b[0]);
            (b[1], b[2]) = (b[2], b[1]);
            (b[4], b[5]) = (b[5], b[4]);
            (b[6], b[7]) = (b[7], b[6]);
            return b;
        }
    }
}
