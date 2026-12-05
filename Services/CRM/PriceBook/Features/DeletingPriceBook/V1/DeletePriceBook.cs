using Ardalis.GuardClauses;
using BuildingBlocks.Core.CQRS;
using CRM.Data;
namespace CRM.PriceBook.Features.DeletingPriceBook.V1;
using CRM.Models;
using Microsoft.EntityFrameworkCore;

public record DeletePriceBook(Guid Id) : ICommand<bool>;

public class DeletePriceBookHandler : ICommandHandler<DeletePriceBook, bool>
{
    private readonly ApplicationDbContext _context;
    private readonly ILogger<DeletePriceBookHandler> _logger;
    public DeletePriceBookHandler(ApplicationDbContext context, ILogger<DeletePriceBookHandler> logger)
    {
        _context = context;
        _logger = logger;
    }

    public async Task<bool> Handle(DeletePriceBook request, CancellationToken cancellationToken)
    {
        Guard.Against.Null(request, nameof(request));
        var entry = await _context.Set<CRM.Models.PriceBook>().FirstOrDefaultAsync(x => x.Id == request.Id, cancellationToken);
        if (entry == null)
            throw new BuildingBlocks.Exceptions.NotFoundException("RECORD NOT FOUND " + request.Id);

        if (entry.IsStandard)
            throw new BuildingBlocks.Exceptions.ServiceDomainException("The Standard Price Book cannot be deleted.");

        var usedInOpportunities = await _context.Set<Opportunity>().AnyAsync(x => x.PriceBookId == request.Id, cancellationToken);
        if (usedInOpportunities)
            throw new BuildingBlocks.Exceptions.ServiceDomainException("Price Book is linked to one or more Opportunities and cannot be deleted. Deactivate it instead.");

        _context.Set<CRM.Models.PriceBook>().Remove(entry);
        return true;
    }
}