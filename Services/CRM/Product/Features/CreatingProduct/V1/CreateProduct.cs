using Ardalis.GuardClauses;
using BuildingBlocks.Core.CQRS;
using BuildingBlocks.Core.Event;
using FluentValidation;
using CRM.Data;
using Microsoft.EntityFrameworkCore;
namespace CRM.Product.Features.CreatingProduct.V1;
using CRM.Models;

public record CreateProduct(string? Code, string Name, string? Description, string? ArabicDescription, string? ProductFamily, bool IsActive, string? Sku = null) : ICommand<ProductResult>, IInternalCommand
{
    public Guid Id { get; init; } = Guid.NewGuid();
}

public record ProductCreatedDomainEvent(Guid Id, string? Code, string Name, string? Description, string? ArabicDescription, string? ProductFamily, bool IsActive) : IDomainEvent;

public class CreateProductValidator : AbstractValidator<CreateProduct>
{
    public CreateProductValidator()
    {
        RuleFor(x => x.Name).NotEmpty().MaximumLength(200);
    }
}

public class CreateProductHandler : ICommandHandler<CreateProduct, ProductResult>
{
    private readonly ApplicationDbContext _context;
    private readonly ILogger<CreateProductHandler> _logger;
    private readonly IMapper _mapper;
    public CreateProductHandler(ApplicationDbContext context, ILogger<CreateProductHandler> logger, IMapper mapper)
    {
        _context = context;
        _logger = logger;
        _mapper = mapper;
    }

    public async Task<ProductResult> Handle(CreateProduct request, CancellationToken cancellationToken)
    {
        _logger.LogInformation("CommandHandler {Command}, Request {Request}", nameof(CreateProduct), request);
        Guard.Against.Null(request, nameof(request));

        var exist = await _context.Set<CRM.Models.Product>().FindAsync(request.Id, cancellationToken);
        if (exist is not null)
        {
            throw new Exceptions.ProductAlreadyExistsException();
        }

        if (!string.IsNullOrWhiteSpace(request.Code))
        {
            var codeExists = await _context.Set<CRM.Models.Product>().AnyAsync(x => x.Code == request.Code, cancellationToken);
            if (codeExists)
            {
                throw new Exceptions.ProductCodeAlreadyExistsException(request.Code);
            }
        }

        var newEntity = new CRM.Models.Product(request.Code, request.Name, request.Description, request.ArabicDescription, request.ProductFamily, request.IsActive)
        { Sku = string.IsNullOrWhiteSpace(request.Sku) ? null : request.Sku.Trim() };
        var entry = (await _context.AddAsync(newEntity, cancellationToken)).Entity;
        var _event = _mapper.Map<ProductCreatedDomainEvent>(entry);
        entry.AddDomainEvent(_event);

        return _mapper.Map<ProductResult>(entry);
    }
}