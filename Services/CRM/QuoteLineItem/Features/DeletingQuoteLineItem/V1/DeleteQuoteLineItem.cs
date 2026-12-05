// CRM/QuoteLineItem/Features/DeletingQuoteLineItem/V1/DeleteQuoteLineItem.cs
using Ardalis.GuardClauses;
using BuildingBlocks.Core.CQRS;
using CRM.Data;
namespace CRM.QuoteLineItem.Features.DeletingQuoteLineItem.V1;
using CRM.Models;
using Microsoft.EntityFrameworkCore;

public record DeleteQuoteLineItem(Guid Id) : ICommand<bool>;

public class DeleteQuoteLineItemHandler : ICommandHandler<DeleteQuoteLineItem, bool>
{
    private readonly ApplicationDbContext _context;
    private readonly ILogger<DeleteQuoteLineItemHandler> _logger;
    public DeleteQuoteLineItemHandler(ApplicationDbContext context, ILogger<DeleteQuoteLineItemHandler> logger)
    {
        _context = context;
        _logger = logger;
    }

    public async System.Threading.Tasks.Task<bool> Handle(DeleteQuoteLineItem request, CancellationToken cancellationToken)
    {
        Guard.Against.Null(request, nameof(request));
        var entry = await _context.Set<CRM.Models.QuoteLineItem>().FirstOrDefaultAsync(x => x.Id == request.Id, cancellationToken);
        if (entry == null)
            throw new BuildingBlocks.Exceptions.NotFoundException("RECORD NOT FOUND " + request.Id);
        await CRM.Quote.ErpQuotes.ThrowIfFromErpAsync(_context, entry.QuoteId, cancellationToken);

        _context.Set<CRM.Models.QuoteLineItem>().Remove(entry);
        return true;
    }
}