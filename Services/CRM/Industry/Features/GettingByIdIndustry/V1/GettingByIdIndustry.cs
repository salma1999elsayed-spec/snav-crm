using Ardalis.GuardClauses;
using BuildingBlocks.Core.CQRS;
using CRM.Data;
namespace CRM.Industry.Features.GettingByIdIndustry.V1;
using CRM.Models;
using Microsoft.EntityFrameworkCore;

public record GetByIdIndustry(Guid Id) : IQuery<IndustryResult>;

public class GetByIdIndustryHandler : IQueryHandler<GetByIdIndustry, IndustryResult>
{
    private readonly IMapper _mapper;
    private readonly ApplicationDbContext _context;
    private readonly ILogger<GetByIdIndustryHandler> _logger;
    public GetByIdIndustryHandler(ApplicationDbContext context, ILogger<GetByIdIndustryHandler> logger, IMapper mapper)
    {
        _context = context;
        _logger = logger;
        _mapper = mapper;
    }

    public async Task<IndustryResult> Handle(GetByIdIndustry request, CancellationToken cancellationToken)
    {
        Guard.Against.Null(request, nameof(request));
        var entry = await _context.Set<CRM.Models.Industry>()
            .Where(t => t.Id == request.Id)
            .FirstOrDefaultAsync(cancellationToken);

        if (entry == null)
            throw new BuildingBlocks.Exceptions.NotFoundException("RECORD NOT FOUND " + request.Id);

        return _mapper.Map<IndustryResult>(entry);
    }
}