using Ardalis.GuardClauses;
using BuildingBlocks.Core.CQRS;
using CRM.Data;
namespace CRM.Product.Features.DeletingProduct.V1;
using Microsoft.EntityFrameworkCore;

public record DeleteProduct(Guid Id) : ICommand<bool>;

public class DeleteProductHandler : ICommandHandler<DeleteProduct, bool>
{
    private readonly ApplicationDbContext _context;
    private readonly ILogger<DeleteProductHandler> _logger;
    public DeleteProductHandler(ApplicationDbContext context, ILogger<DeleteProductHandler> logger)
    {
        _context = context;
        _logger = logger;
    }

    public async Task<bool> Handle(DeleteProduct request, CancellationToken cancellationToken)
    {
        Guard.Against.Null(request, nameof(request));
        var entry = await _context.Set<CRM.Models.Product>().FirstOrDefaultAsync(x => x.Id == request.Id, cancellationToken);
        if (entry == null)
            throw new BuildingBlocks.Exceptions.NotFoundException("RECORD NOT FOUND " + request.Id);

        var usedInPricebook = await _context.Set<CRM.Models.PricebookEntry>().AnyAsync(x => x.ProductId == request.Id, cancellationToken); if (usedInPricebook)
            throw new BuildingBlocks.Exceptions.ServiceDomainException("Product is linked to one or more Price Books and cannot be deleted. Deactivate it instead.");

        _context.Set<CRM.Models.Product>().Remove(entry);
        return true;
    }
}