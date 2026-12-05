// CRM/OpportunityContactRole/Features/GettingAllOpportunityContactRole/V1/GetAllOpportunityContactRole.cs
using BuildingBlocks.Core.CQRS;
using CRM.Data;
namespace CRM.OpportunityContactRole.Features.GettingAllOpportunityContactRole.V1;
using CRM.Models;
using Microsoft.EntityFrameworkCore;

public record GetAllOpportunityContactRole(Guid OpportunityId) : IQuery<System.Collections.Generic.List<OpportunityContactRoleResult>>;

public class GetAllOpportunityContactRoleHandler : IQueryHandler<GetAllOpportunityContactRole, System.Collections.Generic.List<OpportunityContactRoleResult>>
{
    private readonly ApplicationDbContext _context;
    private readonly IMapper _mapper;
    private readonly ILogger<GetAllOpportunityContactRoleHandler> _logger;
    public GetAllOpportunityContactRoleHandler(ApplicationDbContext context, IMapper mapper, ILogger<GetAllOpportunityContactRoleHandler> logger)
    {
        _context = context;
        _mapper = mapper;
        _logger = logger;
    }

    public async System.Threading.Tasks.Task<System.Collections.Generic.List<OpportunityContactRoleResult>> Handle(GetAllOpportunityContactRole request, CancellationToken cancellationToken)
    {
        var entries = await _context.Set<CRM.Models.OpportunityContactRole>()
            .Where(x => x.OpportunityId == request.OpportunityId)
            .ToListAsync(cancellationToken);
        return _mapper.Map<System.Collections.Generic.List<OpportunityContactRoleResult>>(entries);
    }
}