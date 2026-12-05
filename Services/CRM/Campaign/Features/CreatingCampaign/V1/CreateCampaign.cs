using Ardalis.GuardClauses;
using BuildingBlocks.Core.CQRS;
using BuildingBlocks.Core.Event;
using FluentValidation;
using CRM.Data;
namespace CRM.Campaign.Features.CreatingCampaign.V1;
using CRM.Models;

public record CreateCampaign(string Name, string? CampaignType, string Status, DateTime? StartDate, DateTime? EndDate,
    string? Description, Guid? ParentCampaignId, decimal? BudgetedCost, decimal? ActualCost, decimal? ExpectedRevenue, int? NumSent, bool IsActive)
    : ICommand<CampaignResult>, IInternalCommand
{
    public Guid Id { get; init; } = Guid.NewGuid();
}

public record CampaignCreatedDomainEvent(Guid Id, string Name, string? CampaignType, string Status, DateTime? StartDate, DateTime? EndDate,
    string? Description, Guid? ParentCampaignId, decimal? BudgetedCost, decimal? ActualCost, decimal? ExpectedRevenue, int? NumSent, bool IsActive) : IDomainEvent;

public class CreateCampaignValidator : AbstractValidator<CreateCampaign>
{
    public CreateCampaignValidator()
    {
        RuleFor(x => x.Name).NotEmpty().MaximumLength(150);
        RuleFor(x => x.BudgetedCost).GreaterThanOrEqualTo(0).When(x => x.BudgetedCost.HasValue);
        RuleFor(x => x.ActualCost).GreaterThanOrEqualTo(0).When(x => x.ActualCost.HasValue);
        RuleFor(x => x.EndDate).GreaterThanOrEqualTo(x => x.StartDate)
            .When(x => x.StartDate.HasValue && x.EndDate.HasValue)
            .WithMessage("The End Date cannot be before the Start Date.");
    }
}

public class CreateCampaignHandler : ICommandHandler<CreateCampaign, CampaignResult>
{
    private readonly ApplicationDbContext _context;
    private readonly ILogger<CreateCampaignHandler> _logger;
    private readonly IMapper _mapper;
    public CreateCampaignHandler(ApplicationDbContext context, ILogger<CreateCampaignHandler> logger, IMapper mapper)
    {
        _context = context;
        _logger = logger;
        _mapper = mapper;
    }

    public async System.Threading.Tasks.Task<CampaignResult> Handle(CreateCampaign request, CancellationToken cancellationToken)
    {
        _logger.LogInformation("CommandHandler {Command}, Request {Request}", nameof(CreateCampaign), request);
        Guard.Against.Null(request, nameof(request));
        // An unknown parent failed the foreign key with a bare 500.
        await CRM.Campaign.CampaignHierarchy.EnsureValidParentAsync(_context, request.Id, request.ParentCampaignId, cancellationToken);

        var newEntity = new CRM.Models.Campaign(request.Name, request.CampaignType, request.Status, request.StartDate, request.EndDate,
            request.Description, request.ParentCampaignId, request.BudgetedCost, request.ActualCost, request.ExpectedRevenue, request.NumSent, request.IsActive)
        { Id = request.Id };
        var entry = (await _context.AddAsync(newEntity, cancellationToken)).Entity;
        var _event = _mapper.Map<CampaignCreatedDomainEvent>(entry);
        entry.AddDomainEvent(_event);

        return _mapper.Map<CampaignResult>(entry);
    }
}