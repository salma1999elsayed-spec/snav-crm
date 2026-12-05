using Ardalis.GuardClauses;
using BuildingBlocks.Core.CQRS;
using BuildingBlocks.Core.Event;
using CRM.Data;
using FluentValidation;
using Microsoft.EntityFrameworkCore;
namespace CRM.OpportunityProduct.Features.UpdatingOpportunityProduct.V1;
using CRM.Models;
using BuildingBlocks.Web;

public record UpdateOpportunityProduct(Guid Id, decimal Quantity, decimal UnitPrice, decimal Discount, string? Description) : ICommand<OpportunityProductResult>, IInternalCommand;
public record OpportunityProductUpdatedDomainEvent(Guid Id, decimal Quantity, decimal UnitPrice, decimal Discount, decimal TotalPrice) : IDomainEvent;

public class UpdateOpportunityProductValidator : AbstractValidator<UpdateOpportunityProduct>
{
    public UpdateOpportunityProductValidator()
    {
        RuleFor(x => x.Id).NotEmpty();
        RuleFor(x => x.Quantity).GreaterThan(0);
        RuleFor(x => x.Discount).InclusiveBetween(0, 100);
    }
}

public class UpdateOpportunityProductHandler : ICommandHandler<UpdateOpportunityProduct, OpportunityProductResult>
{
    private readonly ApplicationDbContext _context;
    private readonly ILogger<UpdateOpportunityProductHandler> _logger;
    private readonly IMapper _mapper;
    private readonly ICurrentTenantAndUserProvider _userProvider;
    public UpdateOpportunityProductHandler(ApplicationDbContext context, ILogger<UpdateOpportunityProductHandler> logger, IMapper mapper, ICurrentTenantAndUserProvider userProvider)
    {
        _context = context;
        _logger = logger;
        _mapper = mapper;
        _userProvider = userProvider;
    }

    public async Task<OpportunityProductResult> Handle(UpdateOpportunityProduct request, CancellationToken cancellationToken)
    {
        Guard.Against.Null(request, nameof(request));
        var exist = await _context.Set<CRM.Models.OpportunityProduct>().FindAsync(request.Id, cancellationToken);
        if (exist is null)
            throw new BuildingBlocks.Exceptions.ServiceDomainException($"Not Found Record with id({request.Id}) !");

        var totalPrice = request.Quantity * request.UnitPrice * (1 - request.Discount / 100);

        // Same Discount Approval rule as CreateOpportunityProduct: raising a line's discount above the
        // threshold needs approval too, unless the deal already has a request waiting.
        const decimal DiscountApprovalThreshold = 15m;
        if (request.Discount > DiscountApprovalThreshold && exist.Discount <= DiscountApprovalThreshold)
        {
            var alreadyPending = await _context.Set<CRM.Models.DiscountApproval>()
                .AnyAsync(x => x.OpportunityId == exist.OpportunityId && x.Status == "Pending", cancellationToken);
            if (!alreadyPending)
            {
                var pendingStateId = await _context.Set<CRM.OpportunityState.Models.OpportunityState>()
                    .Where(x => x.Name == "Pending Approval")
                    .Select(x => (Guid?)x.Id)
                    .FirstOrDefaultAsync(cancellationToken);
                var opportunity = await _context.Set<Opportunity>().FindAsync(exist.OpportunityId, cancellationToken);
                if (opportunity is not null && pendingStateId.HasValue)
                    opportunity.OpportunityStateId = pendingStateId.Value;

                await _context.AddAsync(new CRM.Models.DiscountApproval(exist.OpportunityId, _userProvider.GetCurrentUserId(), request.Discount, "Pending"), cancellationToken);
            }
        }

        var entry = exist with
        {
            Quantity = request.Quantity,
            UnitPrice = request.UnitPrice,
            Discount = request.Discount,
            Description = request.Description,
            TotalPrice = totalPrice
        };
        _context.Entry(exist).CurrentValues.SetValues(entry);
        await _context.SaveChangesAsync(cancellationToken);

        // إعادة حساب Amount Rollup
        var total = await _context.Set<CRM.Models.OpportunityProduct>()
            .Where(x => x.OpportunityId == entry.OpportunityId)
            .SumAsync(x => x.TotalPrice, cancellationToken);

        var opp = await _context.Set<Opportunity>().FindAsync(entry.OpportunityId, cancellationToken);
        if (opp is not null)
        {
            opp.Amount = total;
            await _context.SaveChangesAsync(cancellationToken);
        }

        var _event = _mapper.Map<OpportunityProductUpdatedDomainEvent>(entry);
        entry.AddDomainEvent(_event);
        return _mapper.Map<OpportunityProductResult>(entry);
    }
}