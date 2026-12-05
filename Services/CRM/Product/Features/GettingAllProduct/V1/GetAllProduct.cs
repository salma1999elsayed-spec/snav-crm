using BuildingBlocks.Core.CQRS;
using CRM.Data;
namespace CRM.Product.Features.GettingAllProduct.V1;
using CRM.Models;
using Microsoft.EntityFrameworkCore;

public record GetAllProduct(bool? ActiveOnly) : IQuery<List<ProductResult>>;

public class GetAllProductHandler : IQueryHandler<GetAllProduct, List<ProductResult>>
{
    private readonly ApplicationDbContext _context;
    private readonly IMapper _mapper;
    private readonly ILogger<GetAllProductHandler> _logger;
    public GetAllProductHandler(ApplicationDbContext context, IMapper mapper, ILogger<GetAllProductHandler> logger)
    {
        _context = context;
        _mapper = mapper;
        _logger = logger;
    }

    public async Task<List<ProductResult>> Handle(GetAllProduct request, CancellationToken cancellationToken)
    {
        // Read only: the whole catalogue is not tracked (thousands of ERP items).
        var query = _context.Set<CRM.Models.Product>().AsNoTracking();
        if (request.ActiveOnly == true)
            query = query.Where(x => x.IsActive);

        var entries = await query.ToListAsync(cancellationToken);
        return _mapper.Map<List<ProductResult>>(entries);
    }
}