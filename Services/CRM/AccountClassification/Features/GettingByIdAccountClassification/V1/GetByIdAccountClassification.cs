using Ardalis.GuardClauses;
using BuildingBlocks.Core.CQRS;
using CRM.Data;
namespace CRM.AccountClassification.Features.GettingByIdAccountClassification.V1;
using CRM.Models;
using Microsoft.EntityFrameworkCore;

public record GetByIdAccountClassification(Guid Id) : IQuery<AccountClassificationResult>;

public class GetByIdAccountClassificationHandler : IQueryHandler<GetByIdAccountClassification, AccountClassificationResult>
{
    private readonly IMapper _mapper;
    private readonly ApplicationDbContext _context;
    private readonly ILogger<GetByIdAccountClassificationHandler> _logger;
    public GetByIdAccountClassificationHandler(ApplicationDbContext context, ILogger<GetByIdAccountClassificationHandler> logger, IMapper mapper)
    {
        _context = context;
        _logger = logger;
        _mapper = mapper;
    }

    public async Task<AccountClassificationResult> Handle(GetByIdAccountClassification request, CancellationToken cancellationToken)
    {
        Guard.Against.Null(request, nameof(request));
        var entry = await _context.Set<CRM.Models.AccountClassification>()
            .Where(t => t.Id == request.Id)
            .FirstOrDefaultAsync(cancellationToken);

        if (entry == null)
            throw new BuildingBlocks.Exceptions.NotFoundException("RECORD NOT FOUND " + request.Id);

        return _mapper.Map<AccountClassificationResult>(entry);
    }
}