// CRM/Quote/Features/DeletingQuote/V1/DeleteQuote.cs
using Ardalis.GuardClauses;
using BuildingBlocks.Core.CQRS;
using CRM.Data;
namespace CRM.Quote.Features.DeletingQuote.V1;
using CRM.Models;
using Microsoft.EntityFrameworkCore;

public record DeleteQuote(Guid Id) : ICommand<bool>;

public class DeleteQuoteHandler : ICommandHandler<DeleteQuote, bool>
{
    private readonly ApplicationDbContext _context;
    private readonly ILogger<DeleteQuoteHandler> _logger;
    public DeleteQuoteHandler(ApplicationDbContext context, ILogger<DeleteQuoteHandler> logger)
    {
        _context = context;
        _logger = logger;
    }

    public async System.Threading.Tasks.Task<bool> Handle(DeleteQuote request, CancellationToken cancellationToken)
    {
        Guard.Against.Null(request, nameof(request));
        var entry = await _context.Set<CRM.Models.Quote>().FirstOrDefaultAsync(x => x.Id == request.Id, cancellationToken);
        if (entry == null)
            throw new BuildingBlocks.Exceptions.NotFoundException("RECORD NOT FOUND " + request.Id);
        // The next ERP sync would only bring it back.
        if (entry.FromErp)
            throw new BuildingBlocks.Exceptions.ConflictException(CRM.Quote.ErpQuotes.ReadOnlyMessage(entry.ErpNo));

        // Order.QuoteId has no cascade, so the database would reject this delete anyway.
        var usedByOrder = await _context.Set<CRM.Models.Order>().AnyAsync(x => x.QuoteId == request.Id, cancellationToken);
        if (usedByOrder)
            throw new BuildingBlocks.Exceptions.ConflictException("This Quote has an Order created from it and cannot be deleted.");

        _context.Set<CRM.Models.Quote>().Remove(entry);
        return true;
    }
}