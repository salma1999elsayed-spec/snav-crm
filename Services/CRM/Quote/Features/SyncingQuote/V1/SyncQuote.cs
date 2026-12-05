// CRM/Quote/Features/SyncingQuote/V1/SyncQuote.cs
using Ardalis.GuardClauses;
using BuildingBlocks.Core.CQRS;
using CRM.Data;
using Microsoft.EntityFrameworkCore;
namespace CRM.Quote.Features.SyncingQuote.V1;
using CRM.Models;

public record SyncQuote(Guid Id) : ICommand<QuoteResult>;

public class SyncQuoteHandler : ICommandHandler<SyncQuote, QuoteResult>
{
    private readonly ApplicationDbContext _context;
    private readonly ILogger<SyncQuoteHandler> _logger;
    private readonly IMapper _mapper;
    public SyncQuoteHandler(ApplicationDbContext context, ILogger<SyncQuoteHandler> logger, IMapper mapper)
    {
        _context = context;
        _logger = logger;
        _mapper = mapper;
    }

    public async System.Threading.Tasks.Task<QuoteResult> Handle(SyncQuote request, CancellationToken cancellationToken)
    {
        Guard.Against.Null(request, nameof(request));

        var quote = await _context.Set<CRM.Models.Quote>().FindAsync(request.Id, cancellationToken);
        if (quote is null)
            throw new BuildingBlocks.Exceptions.NotFoundException("RECORD NOT FOUND " + request.Id);
        if (quote.OpportunityId is not Guid opportunityId)
            throw new BuildingBlocks.Exceptions.ConflictException("This quote is not on an opportunity, so there is nothing to sync it to.");

        // Step 1: unset IsSynced on any other Quote for this Opportunity
        var otherQuotes = await _context.Set<CRM.Models.Quote>()
            .Where(q => q.OpportunityId == quote.OpportunityId && q.Id != quote.Id && q.IsSynced)
            .ToListAsync(cancellationToken);
        foreach (var q in otherQuotes)
            q.IsSynced = false;

        quote.IsSynced = true;

        // Step 2: wipe existing OpportunityProduct line items for this Opportunity
        var existingLineItems = await _context.Set<CRM.Models.OpportunityProduct>()
    .Where(x => x.OpportunityId == quote.OpportunityId)
            .ToListAsync(cancellationToken);
        _context.Set<CRM.Models.OpportunityProduct>().RemoveRange(existingLineItems);

        // Step 3: recreate them from the Quote's line items
        var quoteLineItems = await _context.Set<CRM.Models.QuoteLineItem>()
            .Where(x => x.QuoteId == quote.Id)
            .ToListAsync(cancellationToken);

        decimal total = 0;
        foreach (var qli in quoteLineItems)
        {
            var newLineItem = new CRM.Models.OpportunityProduct(opportunityId, qli.PricebookEntryId, qli.Quantity, qli.UnitPrice, qli.Discount, null);
            await _context.AddAsync(newLineItem, cancellationToken);
            total += qli.TotalPrice;
        }

        // Step 4: update Opportunity.Amount
        var opportunity = await _context.Set<Opportunity>().FindAsync(quote.OpportunityId, cancellationToken);
        if (opportunity is not null)
            opportunity.Amount = total;

        await _context.SaveChangesAsync(cancellationToken);

        return _mapper.Map<QuoteResult>(quote);
    }
}