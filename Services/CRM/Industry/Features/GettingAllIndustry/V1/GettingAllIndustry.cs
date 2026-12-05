using BuildingBlocks.Core.CQRS;
using CRM.Data;
namespace CRM.Industry.Features.GettingAllIndustry.V1;
using CRM.Models;
using Microsoft.EntityFrameworkCore;

public record GetAllIndustry() : IQuery<List<IndustryResult>>;

public class GetAllIndustryHandler : IQueryHandler<GetAllIndustry, List<IndustryResult>>
{
    private readonly ApplicationDbContext _context;
    private readonly IMapper _mapper;
    private readonly ILogger<GetAllIndustryHandler> _logger;
    public GetAllIndustryHandler(ApplicationDbContext context, IMapper mapper, ILogger<GetAllIndustryHandler> logger)
    {
        _context = context;
        _mapper = mapper;
        _logger = logger;
    }

    public async Task<List<IndustryResult>> Handle(GetAllIndustry request, CancellationToken cancellationToken)
    {
        var entries = await _context.Set<CRM.Models.Industry>().ToListAsync(cancellationToken);
        return _mapper.Map<List<IndustryResult>>(entries);
    }
}