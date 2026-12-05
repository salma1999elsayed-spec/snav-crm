namespace CRM.Order;

/// <summary>
/// Sales orders pulled from the ERP (<see cref="CRM.Models.Order.FromErp"/>) are kept as the ERP has them,
/// so CRM refuses to change them or their lines; the ERP sync is their only writer.
/// </summary>
public static class ErpOrders
{
    public static string ReadOnlyMessage(string? orderNumber) =>
        $"This order comes from the ERP{(string.IsNullOrWhiteSpace(orderNumber) ? "" : $" ({orderNumber})")}; change it in the ERP.";

    /// <summary>The account as CRM lists it.</summary>
    public static string? AccountName(CRM.Models.Account? account) =>
        account is null ? null : account.Name ?? account.Description ?? account.Code;
}
