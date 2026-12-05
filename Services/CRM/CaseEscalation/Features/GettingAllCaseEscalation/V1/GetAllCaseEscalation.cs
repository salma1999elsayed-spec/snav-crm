// CRM/CaseEscalation/Features/GettingAllCaseEscalation/V1/GetAllCaseEscalation.cs
using BuildingBlocks.Core.CQRS;
using CRM.Data;
namespace CRM.CaseEscalation.Features.GettingAllCaseEscalation.V1;
using CRM.Models;
using Microsoft.EntityFrameworkCore;

public record GetAllCaseEscalation(Guid CaseId) : IQuery<System.Collections.Generic.List<CaseEscalationResult>>;

public class GetAllCaseEscalationHandler : IQueryHandler<GetAllCaseEscalation, System.Collections.Generic.List<CaseEscalationResult>>
{
    private readonly ApplicationDbContext _context;
    private readonly IMapper _mapper;
    private readonly ILogger<GetAllCaseEscalationHandler> _logger;
    public GetAllCaseEscalationHandler(ApplicationDbContext context, IMapper mapper, ILogger<GetAllCaseEscalationHandler> logger)
    {
        _context = context;
        _mapper = mapper;
        _logger = logger;
    }

    public async System.Threading.Tasks.Task<System.Collections.Generic.List<CaseEscalationResult>> Handle(GetAllCaseEscalation request, CancellationToken cancellationToken)
    {
        var entries = await _context.Set<CRM.Models.CaseEscalation>()
            .Where(x => x.CaseId == request.CaseId)
            .OrderByDescending(x => x.EscalatedAt)
            .ToListAsync(cancellationToken);
        return _mapper.Map<System.Collections.Generic.List<CaseEscalationResult>>(entries);
    }
}