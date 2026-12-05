using Ardalis.GuardClauses;
using BuildingBlocks.Core.CQRS;
using BuildingBlocks.Core.Event;
using CRM.Data;
using FluentValidation;
using Microsoft.EntityFrameworkCore;
namespace CRM.Product.Features.UpdatingProduct.V1;
using CRM.Models;

/// <param name="Sku">Null keeps the stored SKU; an empty string clears it.</param>
public record UpdateProduct(Guid Id, string? Code, string Name, string? Description, string? ArabicDescription, string? ProductFamily, bool IsActive, string? Sku = null) : ICommand<ProductResult>, IInternalCommand;
public record ProductUpdatedDomainEvent(Guid Id, string? Code, string Name, string? Description, string? ArabicDescription, string? ProductFamily, bool IsActive) : IDomainEvent;

public class UpdateProductValidator : AbstractValidator<UpdateProduct>
{
    public UpdateProductValidator()
    {
        RuleFor(x => x.Id).NotEmpty();
        RuleFor(x => x.Name).NotEmpty().MaximumLength(200);
    }
}

public class UpdateProductHandler : ICommandHandler<UpdateProduct, ProductResult>
{
    private readonly ApplicationDbContext _context;
    private readonly ILogger<UpdateProductHandler> _logger;
    private readonly IMapper _mapper;
    public UpdateProductHandler(ApplicationDbContext context, ILogger<UpdateProductHandler> logger, IMapper mapper)
    {
        _context = context;
        _logger = logger;
        _mapper = mapper;
    }

    public async Task<ProductResult> Handle(UpdateProduct request, CancellationToken cancellationToken)
    {
        Guard.Against.Null(request, nameof(request));
        var exist = await _context.Set<CRM.Models.Product>().FindAsync(request.Id, cancellationToken);
        if (exist is null)
            throw new BuildingBlocks.Exceptions.ServiceDomainException($"Not Found Record with id({request.Id}) !");

        if (!string.IsNullOrWhiteSpace(request.Code))
        {
            var codeExists = await _context.Set<CRM.Models.Product>()
                .AnyAsync(x => x.Code == request.Code && x.Id != request.Id, cancellationToken);
            if (codeExists)
                throw new Exceptions.ProductCodeAlreadyExistsException(request.Code);
        }

        var entry = exist with
        {
            Code = request.Code,
            Name = request.Name,
            Description = request.Description,
            ArabicDescription = request.ArabicDescription,
            ProductFamily = request.ProductFamily,
            IsActive = request.IsActive,
            Sku = request.Sku is null ? exist.Sku : (string.IsNullOrWhiteSpace(request.Sku) ? null : request.Sku.Trim())
        };
        _context.Entry(exist).CurrentValues.SetValues(entry);
        var _event = _mapper.Map<ProductUpdatedDomainEvent>(entry);
        entry.AddDomainEvent(_event);
        return _mapper.Map<ProductResult>(entry);
    }
}