using BuildingBlocks.Core.CQRS;
using CRM.Data;
namespace CRM.AssignmentRule.Features.GettingAllAssignmentRule.V1;
using CRM.Models;
using Microsoft.EntityFrameworkCore;

public record GetAllAssignmentRule(string? EntityType, bool? ActiveOnly) : IQuery<System.Collections.Generic.List<AssignmentRuleResult>>;

public class GetAllAssignmentRuleHandler : IQueryHandler<GetAllAssignmentRule, System.Collections.Generic.List<AssignmentRuleResult>>
{
    private readonly ApplicationDbContext _context;
    private readonly IMapper _mapper;
    private readonly ILogger<GetAllAssignmentRuleHandler> _logger;
    public GetAllAssignmentRuleHandler(ApplicationDbContext context, IMapper mapper, ILogger<GetAllAssignmentRuleHandler> logger)
    {
        _context = context;
        _mapper = mapper;
        _logger = logger;
    }

    public async System.Threading.Tasks.Task<System.Collections.Generic.List<AssignmentRuleResult>> Handle(GetAllAssignmentRule request, CancellationToken cancellationToken)
    {
        var query = _context.Set<CRM.Models.AssignmentRule>().AsQueryable();
        if (!string.IsNullOrWhiteSpace(request.EntityType))
            query = query.Where(x => x.EntityType == request.EntityType);
        if (request.ActiveOnly == true)
            query = query.Where(x => x.IsActive);

        var entries = await query.OrderBy(x => x.Priority).ToListAsync(cancellationToken);
        return _mapper.Map<System.Collections.Generic.List<AssignmentRuleResult>>(entries);
    }
}