using BuildingBlocks.Core.CQRS;
using CRM.Data;
namespace CRM.PriceBook.Features.GettingAllPriceBook.V1;
using CRM.Models;
using Microsoft.EntityFrameworkCore;

public record GetAllPriceBook(bool? ActiveOnly) : IQuery<List<PriceBookResult>>;

public class GetAllPriceBookHandler : IQueryHandler<GetAllPriceBook, List<PriceBookResult>>
{
    private readonly ApplicationDbContext _context;
    private readonly IMapper _mapper;
    private readonly ILogger<GetAllPriceBookHandler> _logger;
    public GetAllPriceBookHandler(ApplicationDbContext context, IMapper mapper, ILogger<GetAllPriceBookHandler> logger)
    {
        _context = context;
        _mapper = mapper;
        _logger = logger;
    }

    public async Task<List<PriceBookResult>> Handle(GetAllPriceBook request, CancellationToken cancellationToken)
    {
        var query = _context.Set<CRM.Models.PriceBook>().AsQueryable();
        if (request.ActiveOnly == true)
            query = query.Where(x => x.IsActive);

        var entries = await query.ToListAsync(cancellationToken);
        return _mapper.Map<List<PriceBookResult>>(entries);
    }
}