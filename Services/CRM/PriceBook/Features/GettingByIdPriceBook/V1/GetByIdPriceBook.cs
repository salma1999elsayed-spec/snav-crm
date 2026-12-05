using Ardalis.GuardClauses;
using BuildingBlocks.Core.CQRS;
using CRM.Data;
namespace CRM.PriceBook.Features.GettingByIdPriceBook.V1;
using CRM.Models;
using Microsoft.EntityFrameworkCore;

public record GetByIdPriceBook(Guid Id) : IQuery<PriceBookResult>;

public class GetByIdPriceBookHandler : IQueryHandler<GetByIdPriceBook, PriceBookResult>
{
    private readonly IMapper _mapper;
    private readonly ApplicationDbContext _context;
    private readonly ILogger<GetByIdPriceBookHandler> _logger;
    public GetByIdPriceBookHandler(ApplicationDbContext context, ILogger<GetByIdPriceBookHandler> logger, IMapper mapper)
    {
        _context = context;
        _logger = logger;
        _mapper = mapper;
    }

    public async Task<PriceBookResult> Handle(GetByIdPriceBook request, CancellationToken cancellationToken)
    {
        Guard.Against.Null(request, nameof(request));
        var entry = await _context.Set<CRM.Models.PriceBook>()
            .Where(t => t.Id == request.Id)
            .FirstOrDefaultAsync(cancellationToken);

        if (entry == null)
            throw new BuildingBlocks.Exceptions.NotFoundException("RECORD NOT FOUND " + request.Id);

        return _mapper.Map<PriceBookResult>(entry);
    }
}