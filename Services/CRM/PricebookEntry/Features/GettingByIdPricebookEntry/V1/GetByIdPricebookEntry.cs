using Ardalis.GuardClauses;
using BuildingBlocks.Core.CQRS;
using CRM.Data;
namespace CRM.PricebookEntry.Features.GettingByIdPricebookEntry.V1;
using CRM.Models;
using Microsoft.EntityFrameworkCore;

public record GetByIdPricebookEntry(Guid Id) : IQuery<PricebookEntryResult>;

public class GetByIdPricebookEntryHandler : IQueryHandler<GetByIdPricebookEntry, PricebookEntryResult>
{
    private readonly IMapper _mapper;
    private readonly ApplicationDbContext _context;
    private readonly ILogger<GetByIdPricebookEntryHandler> _logger;
    public GetByIdPricebookEntryHandler(ApplicationDbContext context, ILogger<GetByIdPricebookEntryHandler> logger, IMapper mapper)
    {
        _context = context;
        _logger = logger;
        _mapper = mapper;
    }

    public async Task<PricebookEntryResult> Handle(GetByIdPricebookEntry request, CancellationToken cancellationToken)
    {
        Guard.Against.Null(request, nameof(request));
        var entry = await _context.Set<CRM.Models.PricebookEntry>()
            .Include(t => t.Product)
            .Where(t => t.Id == request.Id)
            .FirstOrDefaultAsync(cancellationToken);

        if (entry == null)
            throw new BuildingBlocks.Exceptions.NotFoundException("RECORD NOT FOUND " + request.Id);

        return _mapper.Map<PricebookEntryResult>(entry);
    }
}