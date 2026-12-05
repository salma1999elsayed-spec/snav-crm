using CRM.Data;
using Microsoft.EntityFrameworkCore;

namespace CRM.Quote;

/// <summary>
/// Quotes pulled from the ERP (<see cref="CRM.Models.Quote.FromErp"/>) are kept as the ERP has them, so CRM
/// refuses to change them or their lines; the ERP sync is their only writer.
/// </summary>
public static class ErpQuotes
{
    public static string ReadOnlyMessage(string? erpNo) =>
        $"This quote comes from the ERP{(string.IsNullOrWhiteSpace(erpNo) ? "" : $" ({erpNo})")}; change it in the ERP.";

    /// <summary>The account as CRM lists it, for a quote that has no opportunity to name it.</summary>
    public static string? AccountName(CRM.Models.Account? account) =>
        account is null ? null : account.Name ?? account.Description ?? account.Code;

    /// <summary>Refuses a change to a line of a quote that came from the ERP.</summary>
    public static async System.Threading.Tasks.Task ThrowIfFromErpAsync(ApplicationDbContext context, Guid quoteId, CancellationToken cancellationToken)
    {
        var quote = await context.Set<CRM.Models.Quote>().AsNoTracking()
            .Where(q => q.Id == quoteId && q.FromErp)
            .Select(q => new { q.ErpNo })
            .FirstOrDefaultAsync(cancellationToken);
        if (quote is not null)
            throw new BuildingBlocks.Exceptions.ConflictException(ReadOnlyMessage(quote.ErpNo));
    }
}
