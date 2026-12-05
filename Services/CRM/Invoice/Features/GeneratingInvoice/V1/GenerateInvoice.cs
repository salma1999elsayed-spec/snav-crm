// CRM/Invoice/Features/GeneratingInvoice/V1/GenerateInvoice.cs
using Ardalis.GuardClauses;
using BuildingBlocks.Core.CQRS;
using BuildingBlocks.Core.Event;
using FluentValidation;
using CRM.Data;
using Microsoft.EntityFrameworkCore;
namespace CRM.Invoice.Features.GeneratingInvoice.V1;
using CRM.Models;

// Bills an Activated or Fulfilled order in full. PaymentTermsDays defaults to InvoiceCalculator.DefaultPaymentTermsDays.
public record GenerateInvoice(Guid OrderId, int? PaymentTermsDays, string? Notes) : ICommand<InvoiceResult>, IInternalCommand
{
    public Guid Id { get; init; } = Guid.NewGuid();
}
public record InvoiceCreatedDomainEvent(Guid Id, string InvoiceNumber, Guid? OrderId, Guid AccountId, string? Currency, DateTime InvoiceDate, DateTime DueDate, decimal TotalAmount) : IDomainEvent;

public class GenerateInvoiceValidator : AbstractValidator<GenerateInvoice>
{
    public GenerateInvoiceValidator()
    {
        RuleFor(x => x.OrderId).NotEmpty();
        RuleFor(x => x.PaymentTermsDays).InclusiveBetween(0, 365).When(x => x.PaymentTermsDays.HasValue);
        RuleFor(x => x.Notes).MaximumLength(1000);
    }
}

public class GenerateInvoiceHandler : ICommandHandler<GenerateInvoice, InvoiceResult>
{
    private const string NumberPrefix = "INV-";
    private const int FirstNumber = 1001;

    private readonly ApplicationDbContext _context;
    private readonly ILogger<GenerateInvoiceHandler> _logger;
    public GenerateInvoiceHandler(ApplicationDbContext context, ILogger<GenerateInvoiceHandler> logger)
    {
        _context = context;
        _logger = logger;
    }

    public async System.Threading.Tasks.Task<InvoiceResult> Handle(GenerateInvoice request, CancellationToken cancellationToken)
    {
        _logger.LogInformation("CommandHandler {Command}, Request {Request}", nameof(GenerateInvoice), request);
        Guard.Against.Null(request, nameof(request));

        var order = await _context.Set<CRM.Models.Order>()
            .Include(x => x.Account)
            .Include(x => x.OrderLineItems).ThenInclude(x => x.PricebookEntry).ThenInclude(x => x!.Product)
            .FirstOrDefaultAsync(x => x.Id == request.OrderId, cancellationToken);
        if (order is null)
            throw new BuildingBlocks.Exceptions.NotFoundException("RECORD NOT FOUND " + request.OrderId);
        if (order.FromErp)
            throw new BuildingBlocks.Exceptions.ConflictException($"{order.OrderNumber} comes from the ERP; it is invoiced in the ERP, and its invoices reach CRM with the ERP sync.");

        if (order.Status != "Activated" && order.Status != "Fulfilled")
            throw new BuildingBlocks.Exceptions.ServiceDomainException(order.Status == "Cancelled"
                ? $"{order.OrderNumber} is cancelled and cannot be invoiced."
                : $"{order.OrderNumber} is {order.Status}. Activate the order before invoicing it.");

        var existing = await _context.Set<CRM.Models.Invoice>().FirstOrDefaultAsync(x => x.OrderId == order.Id, cancellationToken);
        if (existing is not null)
            throw new BuildingBlocks.Exceptions.ConflictException($"{order.OrderNumber} is already invoiced on {existing.InvoiceNumber}.");

        if (order.OrderLineItems.Count == 0)
            throw new BuildingBlocks.Exceptions.ServiceDomainException($"{order.OrderNumber} has no line items to invoice.");

        var today = DateTime.UtcNow.Date;
        var invoice = new CRM.Models.Invoice(
            await NextNumberAsync(cancellationToken), order.Id, order.AccountId, order.OpportunityId,
            await ResolveCurrencyAsync(order.OpportunityId, cancellationToken),
            today, today.AddDays(request.PaymentTermsDays ?? InvoiceCalculator.DefaultPaymentTermsDays),
            Math.Round(order.OrderLineItems.Sum(x => x.TotalPrice), 2), request.Notes)
        { Id = request.Id };

        foreach (var line in order.OrderLineItems)
        {
            var product = line.PricebookEntry?.Product;
            invoice.LineItems.Add(new CRM.Models.InvoiceLineItem(invoice.Id, product?.Id, product?.Name ?? "(product removed)", product?.Code,
                line.Quantity, line.UnitPrice, line.Discount, line.TotalPrice));
        }

        var entry = (await _context.AddAsync(invoice, cancellationToken)).Entity;
        entry.AddDomainEvent(new InvoiceCreatedDomainEvent(entry.Id, entry.InvoiceNumber, entry.OrderId, entry.AccountId,
            entry.Currency, entry.InvoiceDate, entry.DueDate, entry.TotalAmount));

        entry.Order = order;
        return InvoiceCalculator.ToResult(entry, today);
    }

    // INV-1001, INV-1002, ... per tenant. The unique (TenantId, InvoiceNumber) index rejects a
    // concurrent duplicate, so two simultaneous requests cannot issue the same number.
    private async System.Threading.Tasks.Task<string> NextNumberAsync(CancellationToken cancellationToken)
    {
        var numbers = await _context.Set<CRM.Models.Invoice>()
            .Where(x => x.InvoiceNumber.StartsWith(NumberPrefix))
            .Select(x => x.InvoiceNumber)
            .ToListAsync(cancellationToken);
        var highest = numbers
            .Select(n => int.TryParse(n.AsSpan(NumberPrefix.Length), out var value) ? value : 0)
            .DefaultIfEmpty(FirstNumber - 1)
            .Max();
        return NumberPrefix + Math.Max(highest + 1, FirstNumber);
    }

    // Opportunity.CurrencyId holds a Currency id (or, in older rows, a code). Falls back to the corporate currency.
    private async System.Threading.Tasks.Task<string?> ResolveCurrencyAsync(Guid? opportunityId, CancellationToken cancellationToken)
    {
        if (opportunityId.HasValue)
        {
            var currencyId = await _context.Set<Opportunity>()
                .Where(x => x.Id == opportunityId.Value)
                .Select(x => x.CurrencyId)
                .FirstOrDefaultAsync(cancellationToken);
            if (!string.IsNullOrWhiteSpace(currencyId))
            {
                if (!Guid.TryParse(currencyId, out var id))
                    return currencyId;
                var code = await _context.Set<CRM.Models.Currency>().Where(x => x.Id == id).Select(x => x.Code).FirstOrDefaultAsync(cancellationToken);
                if (code is not null)
                    return code;
            }
        }
        return await _context.Set<CRM.Models.Currency>().Where(x => x.IsCorporate).Select(x => x.Code).FirstOrDefaultAsync(cancellationToken);
    }
}
