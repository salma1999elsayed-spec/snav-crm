// CRM/Order/Features/GettingAllOrder/V1/GetAllOrder.cs
using BuildingBlocks.Core.CQRS;
using CRM.Data;
namespace CRM.Order.Features.GettingAllOrder.V1;
using CRM.Models;
using Microsoft.EntityFrameworkCore;

public record GetAllOrder(Guid? AccountId, Guid? OpportunityId, string? Status) : IQuery<System.Collections.Generic.List<OrderResult>>;

public class GetAllOrderHandler : IQueryHandler<GetAllOrder, System.Collections.Generic.List<OrderResult>>
{
    private readonly ApplicationDbContext _context;
    private readonly IMapper _mapper;
    private readonly ILogger<GetAllOrderHandler> _logger;
    public GetAllOrderHandler(ApplicationDbContext context, IMapper mapper, ILogger<GetAllOrderHandler> logger)
    {
        _context = context;
        _mapper = mapper;
        _logger = logger;
    }

    public async System.Threading.Tasks.Task<System.Collections.Generic.List<OrderResult>> Handle(GetAllOrder request, CancellationToken cancellationToken)
    {
        // Copies the ERP sync once made of ERP sales orders are left out: those are read from the ERP now (ErpLive).
        var query = _context.Set<CRM.Models.Order>().Where(x => !x.FromErp);
        if (request.AccountId.HasValue) query = query.Where(x => x.AccountId == request.AccountId.Value);
        if (request.OpportunityId.HasValue) query = query.Where(x => x.OpportunityId == request.OpportunityId.Value);
        if (!string.IsNullOrWhiteSpace(request.Status)) query = query.Where(x => x.Status == request.Status);

        var orders = await query
            .Include(o => o.Account)
            .Include(o => o.Quote)
            .Include(o => o.Opportunity).ThenInclude(p => p!.PriceBook)
            .ToListAsync(cancellationToken);
        var invoiced = (await CRM.Order.Features.GettingPageOrder.V1.GetPageOrdersHandler
            .InvoicedQuery(_context, orders.Select(o => o.Id).ToList()).ToListAsync(cancellationToken)).ToHashSet();
        return orders.Select(o => CRM.Order.Features.GettingPageOrder.V1.GetPageOrdersHandler.ToListRow(_mapper, o, invoiced)).ToList();
    }
}