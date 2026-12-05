// CRM/Payment/Features/RecordingPayment/V1/RecordPayment.cs
using Ardalis.GuardClauses;
using BuildingBlocks.Core.CQRS;
using BuildingBlocks.Core.Event;
using FluentValidation;
using CRM.Data;
using CRM.Invoice;
using CRM.Invoice.Features.GettingByIdInvoice.V1;
namespace CRM.Payment.Features.RecordingPayment.V1;
using CRM.Models;

// Returns the invoice with its recalculated balance, which is what the payment dialog shows next.
public record RecordPayment(Guid InvoiceId, decimal Amount, DateTime PaymentDate, string Method, string? Reference) : ICommand<InvoiceResult>, IInternalCommand
{
    public Guid Id { get; init; } = Guid.NewGuid();
}
public record PaymentRecordedDomainEvent(Guid Id, Guid InvoiceId, decimal Amount, DateTime PaymentDate, string Method, string? Reference) : IDomainEvent;

public class RecordPaymentValidator : AbstractValidator<RecordPayment>
{
    public RecordPaymentValidator()
    {
        RuleFor(x => x.InvoiceId).NotEmpty();
        RuleFor(x => x.Amount).GreaterThan(0).WithMessage("Payment amount must be greater than zero.");
        RuleFor(x => x.PaymentDate).NotEmpty().WithMessage("Enter the payment date.")
            .Must(d => d.Date <= DateTime.UtcNow.Date).WithMessage("Payment date cannot be in the future.");
        RuleFor(x => x.Method).NotEmpty().Must(m => PaymentMethods.All.Contains(m))
            .WithMessage("Method must be one of: " + string.Join(", ", PaymentMethods.All));
        RuleFor(x => x.Reference).MaximumLength(100);
    }
}

public class RecordPaymentHandler : ICommandHandler<RecordPayment, InvoiceResult>
{
    private readonly ApplicationDbContext _context;
    private readonly ILogger<RecordPaymentHandler> _logger;
    public RecordPaymentHandler(ApplicationDbContext context, ILogger<RecordPaymentHandler> logger)
    {
        _context = context;
        _logger = logger;
    }

    public async System.Threading.Tasks.Task<InvoiceResult> Handle(RecordPayment request, CancellationToken cancellationToken)
    {
        _logger.LogInformation("CommandHandler {Command}, Request {Request}", nameof(RecordPayment), request);
        Guard.Against.Null(request, nameof(request));

        var invoice = await InvoiceQueries.LoadFullAsync(_context, request.InvoiceId, cancellationToken);
        if (invoice is null)
            throw new BuildingBlocks.Exceptions.NotFoundException("RECORD NOT FOUND " + request.InvoiceId);
        if (invoice.FromErp)
            throw new BuildingBlocks.Exceptions.ConflictException(CRM.Invoice.ErpInvoices.ReadOnlyMessage(invoice.InvoiceNumber));

        // Same checks as validatePayment in the frontend's invoice.service.ts.
        var balanceDue = InvoiceCalculator.BalanceDue(invoice.TotalAmount, InvoiceCalculator.AmountPaid(invoice.Payments));
        if (balanceDue <= 0)
            throw new BuildingBlocks.Exceptions.ServiceDomainException("This invoice is already paid in full.");
        var amount = Math.Round(request.Amount, 2);
        if (amount > balanceDue)
            throw new BuildingBlocks.Exceptions.ServiceDomainException($"Payment cannot exceed the balance due of {balanceDue:0.00} {invoice.Currency}".TrimEnd() + ".");
        if (request.PaymentDate.Date < invoice.InvoiceDate.Date)
            throw new BuildingBlocks.Exceptions.ServiceDomainException("Payment date cannot be before the invoice date.");

        var payment = new CRM.Models.Payment(invoice.Id, amount, request.PaymentDate.Date, request.Method, request.Reference?.Trim())
        { Id = request.Id };
        // Added as new explicitly: the payment's Id is already set, so reaching it only through the tracked invoice's
        // collection made EF take it for an existing row (an UPDATE of 0 rows, a concurrency error).
        _context.Set<CRM.Models.Payment>().Add(payment);
        invoice.Payments.Add(payment);
        payment.AddDomainEvent(new PaymentRecordedDomainEvent(payment.Id, payment.InvoiceId, payment.Amount, payment.PaymentDate, payment.Method, payment.Reference));

        // Save now so the returned payment carries its CreatedAt (RecordedAt); EfTxBehavior commits it.
        await _context.SaveChangesAsync(cancellationToken);
        return InvoiceCalculator.ToResult(invoice, DateTime.UtcNow.Date);
    }
}
