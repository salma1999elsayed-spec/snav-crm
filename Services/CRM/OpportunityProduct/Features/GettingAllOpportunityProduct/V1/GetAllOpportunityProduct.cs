using BuildingBlocks.Core.CQRS;
using CRM.Data;
namespace CRM.OpportunityProduct.Features.GettingAllOpportunityProduct.V1;
using CRM.Models;
using Microsoft.EntityFrameworkCore;

public record GetAllOpportunityProduct(Guid? OpportunityId) : IQuery<List<OpportunityProductResult>>;

public class GetAllOpportunityProductHandler : IQueryHandler<GetAllOpportunityProduct, List<OpportunityProductResult>>
{
    private readonly ApplicationDbContext _context;
    private readonly IMapper _mapper;
    private readonly ILogger<GetAllOpportunityProductHandler> _logger;
    public GetAllOpportunityProductHandler(ApplicationDbContext context, IMapper mapper, ILogger<GetAllOpportunityProductHandler> logger)
    {
        _context = context;
        _mapper = mapper;
        _logger = logger;
    }

    public async Task<List<OpportunityProductResult>> Handle(GetAllOpportunityProduct request, CancellationToken cancellationToken)
    {
        var query = _context.Set<CRM.Models.OpportunityProduct>().AsQueryable();
        if (request.OpportunityId.HasValue)
            query = query.Where(x => x.OpportunityId == request.OpportunityId.Value);

        var entries = await query.ToListAsync(cancellationToken);
        return _mapper.Map<List<OpportunityProductResult>>(entries);
    }
}