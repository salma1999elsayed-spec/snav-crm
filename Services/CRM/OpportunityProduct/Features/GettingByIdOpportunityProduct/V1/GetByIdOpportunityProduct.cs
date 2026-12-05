using Ardalis.GuardClauses;
using BuildingBlocks.Core.CQRS;
using CRM.Data;
namespace CRM.OpportunityProduct.Features.GettingByIdOpportunityProduct.V1;
using CRM.Models;
using Microsoft.EntityFrameworkCore;

public record GetByIdOpportunityProduct(Guid Id) : IQuery<OpportunityProductResult>;

public class GetByIdOpportunityProductHandler : IQueryHandler<GetByIdOpportunityProduct, OpportunityProductResult>
{
    private readonly IMapper _mapper;
    private readonly ApplicationDbContext _context;
    private readonly ILogger<GetByIdOpportunityProductHandler> _logger;
    public GetByIdOpportunityProductHandler(ApplicationDbContext context, ILogger<GetByIdOpportunityProductHandler> logger, IMapper mapper)
    {
        _context = context;
        _logger = logger;
        _mapper = mapper;
    }

    public async Task<OpportunityProductResult> Handle(GetByIdOpportunityProduct request, CancellationToken cancellationToken)
    {
        Guard.Against.Null(request, nameof(request));
        var entry = await _context.Set<CRM.Models.OpportunityProduct>()
            .Where(t => t.Id == request.Id)
            .FirstOrDefaultAsync(cancellationToken);

        if (entry == null)
            throw new BuildingBlocks.Exceptions.NotFoundException("RECORD NOT FOUND " + request.Id);

        return _mapper.Map<OpportunityProductResult>(entry);
    }
}