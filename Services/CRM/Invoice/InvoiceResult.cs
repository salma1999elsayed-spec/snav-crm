// CRM/Invoice/InvoiceResult.cs
using CRM.Payment;
namespace CRM.Invoice
{
    public record InvoiceResult(Guid Id, string InvoiceNumber, Guid? OrderId, string? OrderNumber, Guid AccountId, string? AccountName,
        Guid? OpportunityId, string? Currency, DateTime InvoiceDate, DateTime DueDate, decimal TotalAmount, string? Notes,
        decimal AmountPaid, decimal BalanceDue, string PaymentStatus,
        List<InvoiceLineItemResult> Items, List<PaymentResult> Payments,
        bool FromErp = false, string? ErpId = null, string? ErpStatus = null);

    public record InvoiceLineItemResult(Guid Id, Guid InvoiceId, Guid? ProductId, string ProductName, string? ProductCode,
        decimal Quantity, decimal UnitPrice, decimal Discount, decimal TotalPrice);

    public static class InvoicePaymentStatuses
    {
        // Kept in step with PAYMENT_STATUSES in the CRM frontend (invoices/invoice.models.ts).
        public const string Unpaid = "Unpaid";
        public const string Partial = "Partial";
        public const string Paid = "Paid";
        public const string Overdue = "Overdue";
    }

    public static class InvoiceCalculator
    {
        public const int DefaultPaymentTermsDays = 30;

        public static decimal AmountPaid(IEnumerable<CRM.Models.Payment> payments) =>
            Math.Round(payments.Sum(p => p.Amount), 2);

        /// <summary>What is paid on the invoice: the ERP's figure for an ERP invoice, else the CRM payments.</summary>
        public static decimal AmountPaid(CRM.Models.Invoice invoice) =>
            invoice.FromErp && invoice.ErpPaidAmount is decimal erpPaid ? Math.Round(erpPaid, 2) : AmountPaid(invoice.Payments);

        public static decimal BalanceDue(decimal totalAmount, decimal amountPaid) =>
            Math.Round(Math.Max(0, totalAmount - amountPaid), 2);

        // Same rules as derivePaymentStatus in the frontend's invoice.service.ts.
        public static string PaymentStatus(decimal totalAmount, decimal amountPaid, DateTime dueDate, DateTime today)
        {
            if (Math.Round(totalAmount - amountPaid, 2) <= 0) return InvoicePaymentStatuses.Paid;
            if (dueDate.Date < today.Date) return InvoicePaymentStatuses.Overdue;
            return amountPaid > 0 ? InvoicePaymentStatuses.Partial : InvoicePaymentStatuses.Unpaid;
        }

        // Expects Order, Account, LineItems and Payments to be loaded when they should appear in the result.
        public static InvoiceResult ToResult(CRM.Models.Invoice invoice, DateTime today)
        {
            var amountPaid = AmountPaid(invoice);
            return new InvoiceResult(
                invoice.Id, invoice.InvoiceNumber, invoice.OrderId, invoice.Order?.OrderNumber, invoice.AccountId, invoice.Account?.Name,
                invoice.OpportunityId, invoice.Currency, invoice.InvoiceDate, invoice.DueDate, invoice.TotalAmount, invoice.Notes,
                amountPaid, BalanceDue(invoice.TotalAmount, amountPaid), PaymentStatus(invoice.TotalAmount, amountPaid, invoice.DueDate, today),
                invoice.LineItems.Select(l => new InvoiceLineItemResult(l.Id, l.InvoiceId, l.ProductId, l.ProductName, l.ProductCode,
                    l.Quantity, l.UnitPrice, l.Discount, l.TotalPrice)).ToList(),
                invoice.Payments.OrderBy(p => p.PaymentDate).Select(PaymentResult.From).ToList(),
                invoice.FromErp, invoice.ErpId, invoice.ErpStatus);
        }
    }
}
