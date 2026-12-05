using System.Text;
using System.Text.RegularExpressions;
using Microsoft.EntityFrameworkCore;

namespace CRM.Account
{
    using CRM.Data;

    /// <summary>
    /// The accounts a new one may duplicate, by the rule the web client's Convert dialog shows the
    /// user (lead-account-match.ts): the same name once punctuation and legal suffixes are set aside
    /// ("Acme Inc." is "Acme"), the same website domain, or the same phone number (its last 9 digits).
    /// </summary>
    public static class AccountDuplicates
    {
        /// <summary>Words a company name carries that do not tell two companies apart.</summary>
        private static readonly HashSet<string> NameNoise = new(StringComparer.Ordinal)
        {
            "inc", "incorporated", "llc", "ltd", "limited", "co", "company", "corp", "corporation",
            "group", "the", "plc", "gmbh", "sa", "sarl", "est", "llp",
        };

        private static readonly Regex NotLetterOrDigit = new(@"[^\p{L}\p{N}\s]", RegexOptions.Compiled);
        private static readonly Regex Scheme = new(@"^[a-z]+://", RegexOptions.Compiled);

        public static string NameKey(string? name)
        {
            var text = NotLetterOrDigit.Replace((name ?? "").ToLowerInvariant().Normalize(NormalizationForm.FormKD), " ");
            return string.Join(' ', text.Split((char[]?)null, StringSplitOptions.RemoveEmptyEntries).Where(w => !NameNoise.Contains(w)));
        }

        public static string WebsiteKey(string? url)
        {
            var site = Scheme.Replace((url ?? "").Trim().ToLowerInvariant(), "");
            if (site.StartsWith("www.", StringComparison.Ordinal)) { site = site[4..]; }
            var end = site.IndexOfAny(new[] { '/', '?', '#' });
            return end < 0 ? site : site[..end];
        }

        /// <summary>A phone's last 9 digits (country and trunk prefixes differ); too short to compare reads as none.</summary>
        public static string PhoneKey(string? phone)
        {
            var digits = new string((phone ?? "").Where(c => char.IsDigit(c) && c < 128).ToArray());
            return digits.Length >= 7 ? digits[^Math.Min(9, digits.Length)..] : "";
        }

        /// <summary>The ids and names of the accounts like this one, the same name first.</summary>
        public static async Task<List<(Guid Id, string Name)>> FindAsync(
            ApplicationDbContext context, string? name, string? url, string? phone, CancellationToken cancellationToken)
        {
            var nameKey = NameKey(name);
            var siteKey = WebsiteKey(url);
            var phoneKey = PhoneKey(phone);
            if (nameKey.Length == 0 && siteKey.Length == 0 && phoneKey.Length == 0) { return new(); }

            // Names are compared after normalizing, which SQL cannot do: read the few columns and match here.
            var accounts = await context.Set<CRM.Models.Account>().AsNoTracking()
                .Select(a => new { a.Id, Name = a.Name ?? a.Description, a.Url, a.Phone })
                .ToListAsync(cancellationToken);

            var byName = accounts.Where(a => nameKey.Length > 0 && NameKey(a.Name) == nameKey).ToList();
            var other = accounts.Where(a => !byName.Contains(a)
                && ((siteKey.Length > 0 && WebsiteKey(a.Url) == siteKey) || (phoneKey.Length > 0 && PhoneKey(a.Phone) == phoneKey)));
            return byName.Concat(other).Select(a => (a.Id, a.Name ?? "")).ToList();
        }
    }
}
