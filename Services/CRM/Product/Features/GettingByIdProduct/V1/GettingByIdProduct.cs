using Ardalis.GuardClauses;
using BuildingBlocks.Core.CQRS;
using CRM.Data;
namespace CRM.Product.Features.GettingByIdProduct.V1;
using CRM.Models;
using Microsoft.EntityFrameworkCore;

public record GetByIdProduct(Guid Id) : IQuery<ProductResult>;

public class GetByIdProductHandler : IQueryHandler<GetByIdProduct, ProductResult>
{
    private readonly IMapper _mapper;
    private readonly ApplicationDbContext _context;
    private readonly ILogger<GetByIdProductHandler> _logger;
    public GetByIdProductHandler(ApplicationDbContext context, ILogger<GetByIdProductHandler> logger, IMapper mapper)
    {
        _context = context;
        _logger = logger;
        _mapper = mapper;
    }

    public async Task<ProductResult> Handle(GetByIdProduct request, CancellationToken cancellationToken)
    {
        Guard.Against.Null(request, nameof(request));
        var entry = await _context.Set<CRM.Models.Product>()
            .Where(t => t.Id == request.Id)
            .FirstOrDefaultAsync(cancellationToken);

        if (entry == null)
            throw new BuildingBlocks.Exceptions.NotFoundException("RECORD NOT FOUND " + request.Id);

        return _mapper.Map<ProductResult>(entry);
    }
}