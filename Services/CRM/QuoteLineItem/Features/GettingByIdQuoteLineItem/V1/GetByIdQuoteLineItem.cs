// CRM/QuoteLineItem/Features/GettingByIdQuoteLineItem/V1/GetByIdQuoteLineItem.cs
using Ardalis.GuardClauses;
using BuildingBlocks.Core.CQRS;
using CRM.Data;
namespace CRM.QuoteLineItem.Features.GettingByIdQuoteLineItem.V1;
using CRM.Models;
using Microsoft.EntityFrameworkCore;

public record GetByIdQuoteLineItem(Guid Id) : IQuery<QuoteLineItemResult>;

public class GetByIdQuoteLineItemHandler : IQueryHandler<GetByIdQuoteLineItem, QuoteLineItemResult>
{
    private readonly ApplicationDbContext _context;
    private readonly IMapper _mapper;
    private readonly ILogger<GetByIdQuoteLineItemHandler> _logger;
    public GetByIdQuoteLineItemHandler(ApplicationDbContext context, IMapper mapper, ILogger<GetByIdQuoteLineItemHandler> logger)
    {
        _context = context;
        _mapper = mapper;
        _logger = logger;
    }

    public async System.Threading.Tasks.Task<QuoteLineItemResult> Handle(GetByIdQuoteLineItem request, CancellationToken cancellationToken)
    {
        Guard.Against.Null(request, nameof(request));
        var entry = await _context.Set<CRM.Models.QuoteLineItem>()
            .Include(x => x.PricebookEntry).ThenInclude(x => x!.Product)
            .FirstOrDefaultAsync(x => x.Id == request.Id, cancellationToken);
        if (entry == null)
            throw new BuildingBlocks.Exceptions.NotFoundException("RECORD NOT FOUND " + request.Id);

        return _mapper.Map<QuoteLineItemResult>(entry);
    }
}
