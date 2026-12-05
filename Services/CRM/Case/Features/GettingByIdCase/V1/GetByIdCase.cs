// CRM/Case/Features/GettingByIdCase/V1/GetByIdCase.cs
using Ardalis.GuardClauses;
using BuildingBlocks.Core.CQRS;
using CRM.Data;
namespace CRM.Case.Features.GettingByIdCase.V1;
using CRM.Models;
using Microsoft.EntityFrameworkCore;

public record GetByIdCase(Guid Id) : IQuery<CaseResult>;

public class GetByIdCaseHandler : IQueryHandler<GetByIdCase, CaseResult>
{
    private readonly IMapper _mapper;
    private readonly ApplicationDbContext _context;
    private readonly ILogger<GetByIdCaseHandler> _logger;
    public GetByIdCaseHandler(ApplicationDbContext context, ILogger<GetByIdCaseHandler> logger, IMapper mapper)
    {
        _context = context;
        _logger = logger;
        _mapper = mapper;
    }

    public async System.Threading.Tasks.Task<CaseResult> Handle(GetByIdCase request, CancellationToken cancellationToken)
    {
        Guard.Against.Null(request, nameof(request));
        var entry = await _context.Set<CRM.Models.Case>()
            .Include(x => x.Account).Include(x => x.Contact)
            .Where(t => t.Id == request.Id)
            .FirstOrDefaultAsync(cancellationToken);

        if (entry == null)
            throw new BuildingBlocks.Exceptions.NotFoundException("RECORD NOT FOUND " + request.Id);

        return _mapper.Map<CaseResult>(entry);
    }
}