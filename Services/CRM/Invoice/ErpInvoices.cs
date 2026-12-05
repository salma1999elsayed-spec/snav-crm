namespace CRM.Invoice;

/// <summary>
/// Sales invoices pulled from the ERP (<see cref="CRM.Models.Invoice.FromErp"/>) are kept as the ERP has them,
/// paid amount included, so CRM refuses to delete them or record payments on them; the ERP sync is their only writer.
/// </summary>
public static class ErpInvoices
{
    public static string ReadOnlyMessage(string? invoiceNumber) =>
        $"This invoice comes from the ERP{(string.IsNullOrWhiteSpace(invoiceNumber) ? "" : $" ({invoiceNumber})")}; it is paid and changed in the ERP.";
}
