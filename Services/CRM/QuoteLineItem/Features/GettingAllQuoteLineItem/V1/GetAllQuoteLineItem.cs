// CRM/QuoteLineItem/Features/GettingAllQuoteLineItem/V1/GetAllQuoteLineItem.cs
using BuildingBlocks.Core.CQRS;
using CRM.Data;
namespace CRM.QuoteLineItem.Features.GettingAllQuoteLineItem.V1;
using CRM.Models;
using Microsoft.EntityFrameworkCore;

public record GetAllQuoteLineItem(Guid QuoteId) : IQuery<System.Collections.Generic.List<QuoteLineItemResult>>;

public class GetAllQuoteLineItemHandler : IQueryHandler<GetAllQuoteLineItem, System.Collections.Generic.List<QuoteLineItemResult>>
{
    private readonly ApplicationDbContext _context;
    private readonly IMapper _mapper;
    public GetAllQuoteLineItemHandler(ApplicationDbContext context, IMapper mapper)
    {
        _context = context;
        _mapper = mapper;
    }

    public async System.Threading.Tasks.Task<System.Collections.Generic.List<QuoteLineItemResult>> Handle(GetAllQuoteLineItem request, CancellationToken cancellationToken)
    {
        if (!await _context.Set<CRM.Models.Quote>().AnyAsync(q => q.Id == request.QuoteId, cancellationToken))
        {
            throw new BuildingBlocks.Exceptions.NotFoundException("RECORD NOT FOUND " + request.QuoteId);
        }
        var entries = await _context.Set<CRM.Models.QuoteLineItem>()
            .Where(x => x.QuoteId == request.QuoteId)
            .ToListAsync(cancellationToken);
        return _mapper.Map<System.Collections.Generic.List<QuoteLineItemResult>>(entries);
    }
}