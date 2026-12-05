using BuildingBlocks.Core.CQRS;
using CRM.Data;
namespace CRM.AccountClassification.Features.GettingAllAccountClassification.V1;
using CRM.Models;
using Microsoft.EntityFrameworkCore;

public record GetAllAccountClassification() : IQuery<List<AccountClassificationResult>>;

public class GetAllAccountClassificationHandler : IQueryHandler<GetAllAccountClassification, List<AccountClassificationResult>>
{
    private readonly ApplicationDbContext _context;
    private readonly IMapper _mapper;
    private readonly ILogger<GetAllAccountClassificationHandler> _logger;
    public GetAllAccountClassificationHandler(ApplicationDbContext context, IMapper mapper, ILogger<GetAllAccountClassificationHandler> logger)
    {
        _context = context;
        _mapper = mapper;
        _logger = logger;
    }

    public async Task<List<AccountClassificationResult>> Handle(GetAllAccountClassification request, CancellationToken cancellationToken)
    {
        var entries = await _context.Set<CRM.Models.AccountClassification>().ToListAsync(cancellationToken);
        return _mapper.Map<List<AccountClassificationResult>>(entries);
    }
}