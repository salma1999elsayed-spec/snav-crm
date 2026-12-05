using CRM.Data;
using CRM.RecordHistory;
using Microsoft.EntityFrameworkCore;

namespace CRM.Accounts;

/// <summary>The account's address parts and currency an update can empty (UpdateAccount.ClearedFields).</summary>
public static class AccountClearableFields
{
    public static readonly IReadOnlySet<string> Names = new HashSet<string>(StringComparer.OrdinalIgnoreCase)
    {
        "BillingStreet", "BillingCity", "BillingState", "BillingZip", "BillingCountry",
        "ShippingStreet", "ShippingCity", "ShippingState", "ShippingZip", "ShippingCountry",
        "CurrencyCode",
    };
}

/// <summary>The account's currency: one of the workspace's CRM currencies, by Code.</summary>
public static class AccountCurrency
{
    /// <summary>The stored Code for what was sent (case as the workspace has it); null for blank; 400 for an unknown one.</summary>
    public static async System.Threading.Tasks.Task<string?> ResolveAsync(ApplicationDbContext context, string? code, CancellationToken cancellationToken)
    {
        if (string.IsNullOrWhiteSpace(code)) { return null; }
        var wanted = code.Trim().ToUpperInvariant();
        var known = await context.Set<CRM.Models.Currency>().AsNoTracking()
            .Where(c => c.Code.ToUpper() == wanted).Select(c => c.Code).FirstOrDefaultAsync(cancellationToken);
        var message = $"'{code.Trim()}' is not one of this workspace's currencies.";
        return known ?? throw new BuildingBlocks.Exceptions.ValidationException(message)
        {
            Errors = new Dictionary<string, string[]> { ["CurrencyCode"] = new[] { message } },
        };
    }
}

/// <summary>The account's Active / Inactive state as UpdateAccount.Status carries it.</summary>
public static class AccountStatuses
{
    public const string Active = "Active";
    public const string Inactive = "Inactive";
}

/// <summary>
/// Writes an account edit to its history, field by field: the old and new value as the user reads
/// them (lookup and parent account names, not ids; the address as one line), who changed it and
/// when. Only Type and Lifecycle Status were logged before, so Account History showed nothing for
/// a renamed account, a new phone or a moved address. The owner is logged by OwnerChange.
/// </summary>
public static class AccountChanges
{
    public static async System.Threading.Tasks.Task TrackAsync(ApplicationDbContext context, CRM.Models.Account before,
        CRM.Models.Account after, string? user, CancellationToken cancellationToken)
    {
        void Text(string field, string? oldValue, string? newValue) =>
            RecordHistoryLog.Track(context, HistoryEntities.Account, after.Id, field, oldValue, newValue, user);

        Text("Account Name", before.Name, after.Name);
        Text("Phone", before.Phone, after.Phone);
        Text("Email", before.Email, after.Email);
        Text("Website", before.Url, after.Url);
        Text("Fax", before.Fax, after.Fax);
        Text("Description", before.Note, after.Note);
        Text("Employees", before.TotalEmployees?.ToString(), after.TotalEmployees?.ToString());
        Text("Annual Revenue", before.AnnualRevenue?.ToString("0.##"), after.AnnualRevenue?.ToString("0.##"));
        Text("Billing Address", BillingLine(before), BillingLine(after));
        Text("Shipping Address", ShippingLine(before), ShippingLine(after));
        Text("Currency", before.CurrencyCode, after.CurrencyCode);

        await Lookup(context.Set<CRM.Models.AccountType>(), before.AccountTypeId, after.AccountTypeId, HistoryFields.Type, t => t.Id, t => t.Description);
        await Lookup(context.Set<CRM.Models.AccountLifecycleStatus>(), before.AccountLifecycleStatusId, after.AccountLifecycleStatusId, HistoryFields.LifecycleStatus, t => t.Id, t => t.Description);
        await Lookup(context.Set<CRM.Models.Industry>(), before.IndustryId, after.IndustryId, "Industry", t => t.Id, t => t.Description);
        await Lookup(context.Set<CRM.Models.AccountClassification>(), before.AccountClassificationId, after.AccountClassificationId, "Rating", t => t.Id, t => t.Description);
        await Lookup(context.Set<CRM.Models.Sector>(), before.SectorId, after.SectorId, "Sector", t => t.Id, t => t.Description);
        await Lookup(context.Set<CRM.Models.Account>(), before.ParentAccountId, after.ParentAccountId, "Parent Account", t => t.Id, t => t.Name ?? t.Description);

        async System.Threading.Tasks.Task Lookup<T>(DbSet<T> set, Guid? oldId, Guid? newId, string field,
            System.Linq.Expressions.Expression<Func<T, Guid>> id, Func<T, string?> name) where T : class
        {
            if (oldId == newId) { return; }
            var ids = new[] { oldId, newId }.Where(x => x.HasValue).Select(x => x!.Value).ToList();
            var key = id.Compile();
            var rows = await set.AsNoTracking().Where(BuildContains(id, ids)).ToListAsync(cancellationToken);
            string? Name(Guid? value) => value is null ? null
                : rows.Where(r => key(r) == value).Select(name).FirstOrDefault() ?? value.ToString();
            Text(field, Name(oldId), Name(newId));
        }
    }

    /// <summary>Applies Active / Inactive from an update, as SetAccountActive does, and logs it.</summary>
    public static void ApplyStatus(ApplicationDbContext context, CRM.Models.Account account, string? status, string? reason, string? user)
    {
        if (string.IsNullOrWhiteSpace(status)) { return; }
        var active = string.Equals(status.Trim(), AccountStatuses.Active, StringComparison.OrdinalIgnoreCase);
        var why = reason?.Trim();
        if (active == account.IsActive && (active || why == account.DeactivationReason)) { return; }

        RecordHistoryLog.Track(context, HistoryEntities.Account, account.Id, HistoryFields.Active,
            account.IsActive ? AccountStatuses.Active : $"{AccountStatuses.Inactive}: {account.DeactivationReason}",
            active ? AccountStatuses.Active : $"{AccountStatuses.Inactive}: {why}", user);
        account.IsActive = active;
        account.DeactivationReason = active ? null : why;
        account.DeactivatedAt = active ? null : DateTime.UtcNow;
        account.DeactivatedBy = active ? null : user;
    }

    private static string? BillingLine(CRM.Models.Account a) =>
        Line(a.BillingStreet, a.BillingCity, a.BillingState, a.BillingZip, a.BillingCountry);

    private static string? ShippingLine(CRM.Models.Account a) =>
        Line(a.ShippingStreet, a.ShippingCity, a.ShippingState, a.ShippingZip, a.ShippingCountry);

    private static string? Line(params string?[] parts)
    {
        var text = string.Join(", ", parts.Select(p => p?.Trim()).Where(p => !string.IsNullOrEmpty(p)));
        return text.Length == 0 ? null : text;
    }

    private static System.Linq.Expressions.Expression<Func<T, bool>> BuildContains<T>(
        System.Linq.Expressions.Expression<Func<T, Guid>> id, List<Guid> ids)
    {
        var parameter = id.Parameters[0];
        var contains = System.Linq.Expressions.Expression.Call(
            System.Linq.Expressions.Expression.Constant(ids), typeof(List<Guid>).GetMethod(nameof(List<Guid>.Contains))!, id.Body);
        return System.Linq.Expressions.Expression.Lambda<Func<T, bool>>(contains, parameter);
    }
}
