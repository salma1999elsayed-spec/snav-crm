// CRM/Order/Features/GettingByIdOrder/V1/GetByIdOrder.cs
using Ardalis.GuardClauses;
using BuildingBlocks.Core.CQRS;
using CRM.Data;
namespace CRM.Order.Features.GettingByIdOrder.V1;
using CRM.Models;
using Microsoft.EntityFrameworkCore;

public record GetByIdOrder(Guid Id) : IQuery<OrderResult>;

public class GetByIdOrderHandler : IQueryHandler<GetByIdOrder, OrderResult>
{
    private readonly ApplicationDbContext _context;
    private readonly IMapper _mapper;
    public GetByIdOrderHandler(ApplicationDbContext context, IMapper mapper)
    {
        _context = context;
        _mapper = mapper;
    }

    public async System.Threading.Tasks.Task<OrderResult> Handle(GetByIdOrder request, CancellationToken cancellationToken)
    {
        Guard.Against.Null(request, nameof(request));
        var entry = await _context.Set<CRM.Models.Order>().Include(x => x.Account).FirstOrDefaultAsync(x => x.Id == request.Id, cancellationToken)
            ?? throw new BuildingBlocks.Exceptions.NotFoundException("RECORD NOT FOUND " + request.Id);

        return _mapper.Map<OrderResult>(entry) with { AccountName = ErpOrders.AccountName(entry.Account) };
    }
}
