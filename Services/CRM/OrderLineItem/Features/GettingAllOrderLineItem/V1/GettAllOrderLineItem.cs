// CRM/OrderLineItem/Features/GettingAllOrderLineItem/V1/GetAllOrderLineItem.cs
using BuildingBlocks.Core.CQRS;
using CRM.Data;
namespace CRM.OrderLineItem.Features.GettingAllOrderLineItem.V1;
using CRM.Models;
using Microsoft.EntityFrameworkCore;

public record GetAllOrderLineItem(Guid OrderId) : IQuery<System.Collections.Generic.List<OrderLineItemResult>>;

public class GetAllOrderLineItemHandler : IQueryHandler<GetAllOrderLineItem, System.Collections.Generic.List<OrderLineItemResult>>
{
    private readonly ApplicationDbContext _context;
    private readonly IMapper _mapper;
    public GetAllOrderLineItemHandler(ApplicationDbContext context, IMapper mapper)
    {
        _context = context;
        _mapper = mapper;
    }

    public async System.Threading.Tasks.Task<System.Collections.Generic.List<OrderLineItemResult>> Handle(GetAllOrderLineItem request, CancellationToken cancellationToken)
    {
        if (!await _context.Set<CRM.Models.Order>().AnyAsync(o => o.Id == request.OrderId, cancellationToken))
        {
            throw new BuildingBlocks.Exceptions.NotFoundException("RECORD NOT FOUND " + request.OrderId);
        }
        var entries = await _context.Set<CRM.Models.OrderLineItem>()
            .Where(x => x.OrderId == request.OrderId)
            .ToListAsync(cancellationToken);
        return _mapper.Map<System.Collections.Generic.List<OrderLineItemResult>>(entries);
    }
}