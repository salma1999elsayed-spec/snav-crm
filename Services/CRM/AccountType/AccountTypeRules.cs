using CRM.Data;
using Microsoft.EntityFrameworkCore;

namespace CRM.AccountType
{
    /// <summary>What a new record on an account is, for the rules its Type sets.</summary>
    public enum AccountRecordKind { Opportunity, Quote, Order }

    /// <summary>
    /// The standard account types and what each lets the CRM do with the account:
    /// - Prospect: opportunities and quotes (sales tracking starts); an order needs a customer.
    /// - Customer - Direct, Customer - Channel, Channel Partner: opportunities, quotes and orders.
    /// - Competitor: none of them; nobody sells to a competitor.
    /// An account with no type, or one of the older types (Company, Individual), takes them all.
    /// A type is known by its code, or by its English name for a tenant that added it by hand.
    /// </summary>
    public static class AccountTypeRules
    {
        public const string ProspectCode = "ACT-03";
        public const string CustomerDirectCode = "ACT-04";
        public const string CustomerChannelCode = "ACT-05";
        public const string ChannelPartnerCode = "ACT-06";
        public const string CompetitorCode = "ACT-07";

        /// <summary>The standard types, as seeded: code, English name, Arabic name.</summary>
        public static readonly (string Code, string Name, string ArabicName)[] StandardTypes =
        {
            (ProspectCode, "Prospect", "عميل محتمل"),
            (CustomerDirectCode, "Customer - Direct", "عميل مباشر"),
            (CustomerChannelCode, "Customer - Channel", "عميل موزع"),
            (ChannelPartnerCode, "Channel Partner", "شريك تجاري"),
            (CompetitorCode, "Competitor", "منافس"),
        };

        public static bool IsCompetitor(string? code, string? name) => Is(code, name, CompetitorCode, "Competitor");
        public static bool IsProspect(string? code, string? name) => Is(code, name, ProspectCode, "Prospect");

        /// <summary>Why the account's type does not take this record, or null when it does.</summary>
        public static string? RefusalFor(string? code, string? name, AccountRecordKind kind)
        {
            if (IsCompetitor(code, name))
                return $"This account is a Competitor, so it takes no {Plural(kind)}. Change its Type if it is not one.";
            if (kind == AccountRecordKind.Order && IsProspect(code, name))
                return "This account is a Prospect. Change its Type to a customer (Customer - Direct or Customer - Channel) before placing an order.";
            return null;
        }

        /// <summary>Refuses (409) a new opportunity, quote or order the account's type does not take.</summary>
        public static async System.Threading.Tasks.Task EnsureAllowsAsync(ApplicationDbContext context, Guid? accountId,
            AccountRecordKind kind, CancellationToken cancellationToken)
        {
            if (!accountId.HasValue || accountId.Value == Guid.Empty) return;
            var type = await context.Set<CRM.Models.Account>().AsNoTracking()
                .Where(a => a.Id == accountId.Value && a.AccountType != null)
                .Select(a => new { a.AccountType!.Code, a.AccountType.Description })
                .FirstOrDefaultAsync(cancellationToken);
            if (type is null) return;
            var refusal = RefusalFor(type.Code, type.Description, kind);
            if (refusal is not null) throw new BuildingBlocks.Exceptions.ConflictException(refusal);
        }

        private static bool Is(string? code, string? name, string standardCode, string standardName)
            => string.Equals(code?.Trim(), standardCode, StringComparison.OrdinalIgnoreCase)
               || string.Equals(name?.Trim(), standardName, StringComparison.OrdinalIgnoreCase);

        private static string Plural(AccountRecordKind kind) => kind switch
        {
            AccountRecordKind.Opportunity => "opportunities",
            AccountRecordKind.Quote => "quotes",
            _ => "orders",
        };
    }
}
