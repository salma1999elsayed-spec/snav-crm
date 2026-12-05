using App.Grpc.Protobuf.Common.v1.DTO;
using BuildingBlocks.Core.CQRS;
using BuildingBlocks.ServiceContracts.EfHelpers;
using CRM.Data;
using CRM.Shared;
using Microsoft.EntityFrameworkCore;

namespace CRM.PricebookEntry.Features.GettingPagePricebookEntry.V1;

/// <summary>One page of price book entries (of a book or a product), searched by the product name or code.</summary>
public record GetPagePricebookEntries(CommonGetPageReqDto Request) : IQuery<GetPagePricebookEntriesResult>;
public record GetPagePricebookEntriesResult(System.Collections.Generic.List<PricebookEntryResult> Items, CommonPageInfoResDto PageInfo);

public class GetPagePricebookEntriesHandler : IQueryHandler<GetPagePricebookEntries, GetPagePricebookEntriesResult>
{
    private readonly ApplicationDbContext _context;
    private readonly IMapper _mapper;
    private readonly ISettings _settings;
    private readonly ILogger<GetPagePricebookEntriesHandler> _logger;

    public GetPagePricebookEntriesHandler(ApplicationDbContext context, IMapper mapper, ISettings settings, ILogger<GetPagePricebookEntriesHandler> logger)
    {
        _context = context;
        _mapper = mapper;
        _settings = settings;
        _logger = logger;
    }

    public async System.Threading.Tasks.Task<GetPagePricebookEntriesResult> Handle(GetPagePricebookEntries request, CancellationToken cancellationToken)
    {
        var req = request.Request;
        var search = PagedQuery.Search(req);
        // With its product, which names the entry in the response (ProductName, ProductCode).
        var query = _context.Set<CRM.Models.PricebookEntry>().AsNoTracking().Include(x => x.Product)
            .Where(x => search == null || x.Product != null && (x.Product.Name.Contains(search) || (x.Product.Code != null && x.Product.Code.Contains(search))))
            .ApplyCrmFilters<CRM.Models.PricebookEntry, Guid>(req.Filters, _logger);
        query = req.Orders.Count > 0 ? query.ApplyOrders<CRM.Models.PricebookEntry, Guid>(req.Orders, _logger) : query.OrderBy(x => x.Product!.Name);
        var (rows, pageInfo) = await query.ReadPageAsync(_settings, req, cancellationToken);
        return new GetPagePricebookEntriesResult(rows.Select(x => _mapper.Map<PricebookEntryResult>(x)).ToList(), pageInfo);
    }
}
