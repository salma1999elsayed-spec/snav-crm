// CRM/Payment/PaymentResult.cs
namespace CRM.Payment
{
    // RecordedAt is when the payment was entered; PaymentDate is when the money was received.
    public record PaymentResult(Guid Id, Guid InvoiceId, decimal Amount, DateTime PaymentDate, string Method, string? Reference, DateTime RecordedAt)
    {
        public static PaymentResult From(CRM.Models.Payment p) =>
            new(p.Id, p.InvoiceId, p.Amount, p.PaymentDate, p.Method, p.Reference, p.CreatedAt);
    }

    public static class PaymentMethods
    {
        // Kept in step with PAYMENT_METHODS in the CRM frontend (invoices/invoice.models.ts).
        public static readonly string[] All = { "Bank Transfer", "Credit Card", "Cash", "Check", "Other" };
    }
}
