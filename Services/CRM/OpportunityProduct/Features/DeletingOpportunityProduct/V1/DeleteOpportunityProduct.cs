using Ardalis.GuardClauses;
using BuildingBlocks.Core.CQRS;
using CRM.Data;
namespace CRM.OpportunityProduct.Features.DeletingOpportunityProduct.V1;
using CRM.Models;
using Microsoft.EntityFrameworkCore;

public record DeleteOpportunityProduct(Guid Id) : ICommand<bool>;

public class DeleteOpportunityProductHandler : ICommandHandler<DeleteOpportunityProduct, bool>
{
    private readonly ApplicationDbContext _context;
    private readonly ILogger<DeleteOpportunityProductHandler> _logger;
    public DeleteOpportunityProductHandler(ApplicationDbContext context, ILogger<DeleteOpportunityProductHandler> logger)
    {
        _context = context;
        _logger = logger;
    }

    public async Task<bool> Handle(DeleteOpportunityProduct request, CancellationToken cancellationToken)
    {
        Guard.Against.Null(request, nameof(request));
        var entry = await _context.Set<CRM.Models.OpportunityProduct>().FirstOrDefaultAsync(x => x.Id == request.Id, cancellationToken);
        if (entry == null)
            throw new BuildingBlocks.Exceptions.NotFoundException("RECORD NOT FOUND " + request.Id);

        var opportunityId = entry.OpportunityId;
        _context.Set<CRM.Models.OpportunityProduct>().Remove(entry);
        await _context.SaveChangesAsync(cancellationToken);

        // إعادة حساب Amount Rollup بعد الحذف
        var total = await _context.Set<CRM.Models.OpportunityProduct>()
            .Where(x => x.OpportunityId == opportunityId)
            .SumAsync(x => x.TotalPrice, cancellationToken);

        var opp = await _context.Set<Opportunity>().FindAsync(opportunityId, cancellationToken);
        if (opp is not null)
        {
            opp.Amount = total > 0 ? total : opp.Amount; // لو مفيش منتجات تاني، سيبي آخر Amount يدوي
            await _context.SaveChangesAsync(cancellationToken);
        }

        return true;
    }
}