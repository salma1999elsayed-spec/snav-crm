using Ardalis.GuardClauses;
using BuildingBlocks.Core.CQRS;
using BuildingBlocks.Core.Event;
using FluentValidation;
using CRM.Data;
using Microsoft.EntityFrameworkCore;
namespace CRM.OpportunityProduct.Features.CreatingOpportunityProduct.V1;
using CRM.Models;
using BuildingBlocks.Web;

public record CreateOpportunityProduct(Guid OpportunityId, Guid PricebookEntryId, decimal Quantity, decimal? UnitPrice, decimal Discount, string? Description) : ICommand<OpportunityProductResult>, IInternalCommand
{
    public Guid Id { get; init; } = Guid.NewGuid();
}

public record OpportunityProductCreatedDomainEvent(Guid Id, Guid OpportunityId, Guid PricebookEntryId, decimal Quantity, decimal UnitPrice, decimal Discount, decimal TotalPrice) : IDomainEvent;

public class CreateOpportunityProductValidator : AbstractValidator<CreateOpportunityProduct>
{
    public CreateOpportunityProductValidator()
    {
        RuleFor(x => x.OpportunityId).NotEmpty();
        RuleFor(x => x.PricebookEntryId).NotEmpty();
        RuleFor(x => x.Quantity).GreaterThan(0);
        RuleFor(x => x.Discount).InclusiveBetween(0, 100);
    }
}

public class CreateOpportunityProductHandler : ICommandHandler<CreateOpportunityProduct, OpportunityProductResult>
{
    private readonly ApplicationDbContext _context;
    private readonly ILogger<CreateOpportunityProductHandler> _logger;
    private readonly IMapper _mapper;
    private readonly ICurrentTenantAndUserProvider _userProvider;
    public CreateOpportunityProductHandler(ApplicationDbContext context, ILogger<CreateOpportunityProductHandler> logger, IMapper mapper, ICurrentTenantAndUserProvider userProvider)
    {
        _context = context;
        _logger = logger;
        _mapper = mapper;
        _userProvider = userProvider;
    }

    public async System.Threading.Tasks.Task<OpportunityProductResult> Handle(CreateOpportunityProduct request, CancellationToken cancellationToken)
    {
        _logger.LogInformation("CommandHandler {Command}, Request {Request}", nameof(CreateOpportunityProduct), request);
        Guard.Against.Null(request, nameof(request));

        var opportunity = await _context.Set<Opportunity>().FindAsync(request.OpportunityId, cancellationToken);
        if (opportunity is null)
            throw new BuildingBlocks.Exceptions.ConflictException($"There is NO Opportunity with this Id ({request.OpportunityId})");

        // Active entry, product and price book, in the deal's currency (SellableEntry).
        var pricebookEntry = await CRM.PricebookEntry.SellableEntry.EnsureAsync(_context, request.PricebookEntryId, opportunity.Id, cancellationToken);

        // لو الأوبورتيونيتي مربوطة بـ Price Book معين، لازم الـ Entry يكون من نفس الـ Price Book
        if (opportunity.PriceBookId.HasValue && opportunity.PriceBookId.Value != pricebookEntry.PriceBookId)
            throw new BuildingBlocks.Exceptions.ServiceDomainException("This product does not belong to the Opportunity's selected Price Book.");

        var unitPrice = request.UnitPrice ?? pricebookEntry.ListPrice;

        // Discount Approval Workflow: threshold check
        const decimal DiscountApprovalThreshold = 15m;
        if (request.Discount > DiscountApprovalThreshold)
        {
            var pendingStateId = await _context.Set<CRM.OpportunityState.Models.OpportunityState>()
                .Where(x => x.Name == "Pending Approval")
                .Select(x => (Guid?)x.Id)
                .FirstOrDefaultAsync(cancellationToken);

            if (pendingStateId.HasValue)
                opportunity.OpportunityStateId = pendingStateId.Value;

            var approvalRequest = new CRM.Models.DiscountApproval(opportunity.Id, _userProvider.GetCurrentUserId(), request.Discount, "Pending");
            await _context.AddAsync(approvalRequest, cancellationToken);
        }

        var newEntity = new CRM.Models.OpportunityProduct(request.OpportunityId, request.PricebookEntryId, request.Quantity, unitPrice, request.Discount, request.Description);
        var entry = (await _context.AddAsync(newEntity, cancellationToken)).Entity;
        await _context.SaveChangesAsync(cancellationToken);

        // إعادة حساب Amount Rollup
        await RecalculateOpportunityAmount(request.OpportunityId, cancellationToken);

        var _event = _mapper.Map<OpportunityProductCreatedDomainEvent>(entry);
        entry.AddDomainEvent(_event);

        return _mapper.Map<OpportunityProductResult>(entry);
    }

    private async System.Threading.Tasks.Task RecalculateOpportunityAmount(Guid opportunityId, CancellationToken cancellationToken)
    {
        var total = await _context.Set<CRM.Models.OpportunityProduct>()
            .Where(x => x.OpportunityId == opportunityId)
            .SumAsync(x => x.TotalPrice, cancellationToken);

        var opp = await _context.Set<Opportunity>().FindAsync(opportunityId, cancellationToken);
        if (opp is not null)
        {
            opp.Amount = total;
            await _context.SaveChangesAsync(cancellationToken);
        }
    }
}