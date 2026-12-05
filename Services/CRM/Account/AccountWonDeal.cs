using CRM.Data;
using CRM.RecordHistory;
using Microsoft.EntityFrameworkCore;

namespace CRM.Account;

/// <summary>
/// What a won deal does to its account: an account that buys from us is a
/// customer. When one of its opportunities becomes Closed Won:
/// - its Lifecycle Status moves to Active Customer from none, Prospect, Inactive Customer or Former Customer;
/// - its Type moves from Prospect to Customer - Direct (a partner, a channel customer or no type is left as it is).
/// Both go to the account's history. Nothing else on the account changes: the deal's stage, close date
/// and products stay the deal's own.
/// </summary>
public static class AccountWonDeal
{
    public const string ProspectStatusCode = "LCS-001";
    public const string ActiveCustomerStatusCode = "LCS-002";
    public const string InactiveCustomerStatusCode = "LCS-003";
    public const string FormerCustomerStatusCode = "LCS-004";

    /// <summary>Whether a stage is Closed Won, by its name.</summary>
    public static bool IsClosedWon(string? stageName)
        => string.Equals((stageName ?? "").Trim(), "Closed Won", StringComparison.OrdinalIgnoreCase);

    /// <summary>
    /// Makes the account a customer. Runs inside the opportunity's update, before its SaveChanges,
    /// so the deal and its account are saved together.
    /// </summary>
    public static async System.Threading.Tasks.Task ApplyAsync(ApplicationDbContext context, Guid? accountId, string? userId,
        CancellationToken cancellationToken)
    {
        if (!accountId.HasValue || accountId.Value == Guid.Empty) return;
        var account = await context.Set<CRM.Models.Account>().FindAsync(new object[] { accountId.Value }, cancellationToken);
        if (account is null) return;

        var statuses = await context.Set<CRM.Models.AccountLifecycleStatus>().AsNoTracking()
            .Select(s => new { s.Id, s.Code, s.Description })
            .ToListAsync(cancellationToken);
        var active = statuses.FirstOrDefault(s => s.Code == ActiveCustomerStatusCode)
            ?? statuses.FirstOrDefault(s => string.Equals(s.Description, "Active Customer", StringComparison.OrdinalIgnoreCase));
        var current = statuses.FirstOrDefault(s => s.Id == account.AccountLifecycleStatusId);
        var becomesActive = active is not null && account.AccountLifecycleStatusId != active.Id
            && (current is null || IsOneOf(current.Code, current.Description,
                (ProspectStatusCode, "Prospect"), (InactiveCustomerStatusCode, "Inactive Customer"), (FormerCustomerStatusCode, "Former Customer")));
        var now = DateTime.UtcNow;
        if (becomesActive)
        {
            RecordHistoryLog.Track(context, HistoryEntities.Account, account.Id, HistoryFields.LifecycleStatus,
                current?.Description, active!.Description, userId);
            account.AccountLifecycleStatusId = active.Id;
        }

        var type = account.AccountTypeId.HasValue
            ? await context.Set<CRM.Models.AccountType>().AsNoTracking().Where(t => t.Id == account.AccountTypeId.Value)
                .Select(t => new { t.Code, t.Description }).FirstOrDefaultAsync(cancellationToken)
            : null;
        var becomesCustomer = false;
        if (type is not null && CRM.AccountType.AccountTypeRules.IsProspect(type.Code, type.Description))
        {
            var customer = await context.Set<CRM.Models.AccountType>().AsNoTracking()
                .Where(t => t.Code == CRM.AccountType.AccountTypeRules.CustomerDirectCode || t.Description == "Customer - Direct")
                .OrderBy(t => t.Code == CRM.AccountType.AccountTypeRules.CustomerDirectCode ? 0 : 1)
                .Select(t => new { t.Id, t.Description }).FirstOrDefaultAsync(cancellationToken);
            if (customer is not null)
            {
                RecordHistoryLog.Track(context, HistoryEntities.Account, account.Id, HistoryFields.Type,
                    type.Description, customer.Description, userId);
                account.AccountTypeId = customer.Id;
                becomesCustomer = true;
            }
        }

        if (becomesActive || becomesCustomer)
        {
            account.LastModified = now;
            account.LastModifiedBy = string.IsNullOrWhiteSpace(userId) ? "0" : userId;
        }
    }

    private static bool IsOneOf(string? code, string? name, params (string Code, string Name)[] options)
        => options.Any(o => string.Equals(code, o.Code, StringComparison.OrdinalIgnoreCase)
            || string.Equals((name ?? "").Trim(), o.Name, StringComparison.OrdinalIgnoreCase));
}
