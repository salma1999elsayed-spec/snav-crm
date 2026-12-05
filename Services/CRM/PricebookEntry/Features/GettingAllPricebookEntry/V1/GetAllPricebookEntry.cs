using BuildingBlocks.Core.CQRS;
using CRM.Data;
namespace CRM.PricebookEntry.Features.GettingAllPricebookEntry.V1;
using CRM.Models;
using Microsoft.EntityFrameworkCore;

public record GetAllPricebookEntry(Guid? PriceBookId, bool? ActiveOnly, Guid? ProductId = null) : IQuery<List<PricebookEntryResult>>;

public class GetAllPricebookEntryHandler : IQueryHandler<GetAllPricebookEntry, List<PricebookEntryResult>>
{
    private readonly ApplicationDbContext _context;
    private readonly IMapper _mapper;
    private readonly ILogger<GetAllPricebookEntryHandler> _logger;
    public GetAllPricebookEntryHandler(ApplicationDbContext context, IMapper mapper, ILogger<GetAllPricebookEntryHandler> logger)
    {
        _context = context;
        _mapper = mapper;
        _logger = logger;
    }

    public async Task<List<PricebookEntryResult>> Handle(GetAllPricebookEntry request, CancellationToken cancellationToken)
    {
        // Read only: every price list's entries, with their product, are not tracked (an ERP catalogue is large).
        // The product is included: without it the response's ProductName and ProductCode were empty, and the
        // opportunity's Add Product listed prices with no product name.
        var query = _context.Set<CRM.Models.PricebookEntry>().AsNoTrackingWithIdentityResolution().Include(x => x.Product).AsQueryable();
        if (request.PriceBookId.HasValue)
            query = query.Where(x => x.PriceBookId == request.PriceBookId.Value);
        if (request.ProductId.HasValue)
            query = query.Where(x => x.ProductId == request.ProductId.Value);
        if (request.ActiveOnly == true)
            query = query.Where(x => x.IsActive);

        var entries = await query.ToListAsync(cancellationToken);
        return _mapper.Map<List<PricebookEntryResult>>(entries);
    }
}