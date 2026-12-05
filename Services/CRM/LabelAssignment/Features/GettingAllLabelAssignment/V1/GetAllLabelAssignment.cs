using BuildingBlocks.Core.CQRS;
using CRM.Data;
namespace CRM.LabelAssignment.Features.GettingAllLabelAssignment.V1;
using CRM.Models;
using Microsoft.EntityFrameworkCore;

public record GetAllLabelAssignment(Guid? LeadId, Guid? ContactId, Guid? AccountId, Guid? OpportunityId)
    : IQuery<System.Collections.Generic.List<LabelAssignmentResult>>;

public class GetAllLabelAssignmentHandler : IQueryHandler<GetAllLabelAssignment, System.Collections.Generic.List<LabelAssignmentResult>>
{
    private readonly ApplicationDbContext _context;
    private readonly IMapper _mapper;
    private readonly ILogger<GetAllLabelAssignmentHandler> _logger;
    public GetAllLabelAssignmentHandler(ApplicationDbContext context, IMapper mapper, ILogger<GetAllLabelAssignmentHandler> logger)
    {
        _context = context;
        _mapper = mapper;
        _logger = logger;
    }

    public async System.Threading.Tasks.Task<System.Collections.Generic.List<LabelAssignmentResult>> Handle(GetAllLabelAssignment request, CancellationToken cancellationToken)
    {
        var query = _context.Set<CRM.Models.LabelAssignment>().AsQueryable();
        if (request.LeadId.HasValue) query = query.Where(x => x.LeadId == request.LeadId.Value);
        if (request.ContactId.HasValue) query = query.Where(x => x.ContactId == request.ContactId.Value);
        if (request.AccountId.HasValue) query = query.Where(x => x.AccountId == request.AccountId.Value);
        if (request.OpportunityId.HasValue) query = query.Where(x => x.OpportunityId == request.OpportunityId.Value);

        var entries = await query.ToListAsync(cancellationToken);
        return _mapper.Map<System.Collections.Generic.List<LabelAssignmentResult>>(entries);
    }
}