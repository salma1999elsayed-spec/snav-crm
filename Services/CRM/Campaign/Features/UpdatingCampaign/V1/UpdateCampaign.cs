// CRM/Campaign/Features/UpdatingCampaign/V1/UpdateCampaign.cs
using Ardalis.GuardClauses;
using BuildingBlocks.Core.CQRS;
using BuildingBlocks.Core.Event;
using CRM.Data;
using FluentValidation;
namespace CRM.Campaign.Features.UpdatingCampaign.V1;
using CRM.Models;

public record UpdateCampaign(Guid Id, string Name, string? CampaignType, string Status, DateTime? StartDate, DateTime? EndDate,
    string? Description, decimal? BudgetedCost, decimal? ActualCost, decimal? ExpectedRevenue, int? NumSent, bool IsActive,
    // The parent campaign: unset keeps the stored one, ClearParent removes it.
    Guid? ParentCampaignId = null, bool ClearParent = false)
    : ICommand<CampaignResult>, IInternalCommand;
public record CampaignUpdatedDomainEvent(Guid Id, string Name, string? CampaignType, string Status, DateTime? StartDate, DateTime? EndDate,
    string? Description, Guid? ParentCampaignId, decimal? BudgetedCost, decimal? ActualCost, decimal? ExpectedRevenue, int? NumSent, bool IsActive) : IDomainEvent;

public class UpdateCampaignValidator : AbstractValidator<UpdateCampaign>
{
    public UpdateCampaignValidator()
    {
        RuleFor(x => x.Id).NotEmpty();
        RuleFor(x => x.Name).NotEmpty().MaximumLength(150);
        RuleFor(x => x.BudgetedCost).GreaterThanOrEqualTo(0).When(x => x.BudgetedCost.HasValue);
        RuleFor(x => x.ActualCost).GreaterThanOrEqualTo(0).When(x => x.ActualCost.HasValue);
        RuleFor(x => x.EndDate).GreaterThanOrEqualTo(x => x.StartDate)
            .When(x => x.StartDate.HasValue && x.EndDate.HasValue)
            .WithMessage("The End Date cannot be before the Start Date.");
    }
}

public class UpdateCampaignHandler : ICommandHandler<UpdateCampaign, CampaignResult>
{
    private readonly ApplicationDbContext _context;
    private readonly ILogger<UpdateCampaignHandler> _logger;
    private readonly IMapper _mapper;
    public UpdateCampaignHandler(ApplicationDbContext context, ILogger<UpdateCampaignHandler> logger, IMapper mapper)
    {
        _context = context;
        _logger = logger;
        _mapper = mapper;
    }

    public async System.Threading.Tasks.Task<CampaignResult> Handle(UpdateCampaign request, CancellationToken cancellationToken)
    {
        Guard.Against.Null(request, nameof(request));
        var exist = await _context.Set<CRM.Models.Campaign>().FindAsync(request.Id, cancellationToken);
        if (exist is null)
            throw new BuildingBlocks.Exceptions.ServiceDomainException($"Not Found Record with id({request.Id}) !");

        // The parent could only be set on create: the update had no field for it.
        var parentId = request.ClearParent ? null : request.ParentCampaignId ?? exist.ParentCampaignId;
        if (parentId != exist.ParentCampaignId)
        {
            await CRM.Campaign.CampaignHierarchy.EnsureValidParentAsync(_context, exist.Id, parentId, cancellationToken);
        }

        var entry = exist with
        {
            ParentCampaignId = parentId,
            Name = request.Name,
            CampaignType = request.CampaignType,
            Status = request.Status,
            StartDate = request.StartDate,
            EndDate = request.EndDate,
            Description = request.Description,
            BudgetedCost = request.BudgetedCost,
            ActualCost = request.ActualCost,
            ExpectedRevenue = request.ExpectedRevenue,
            NumSent = request.NumSent,
            IsActive = request.IsActive
        };
        _context.Entry(exist).CurrentValues.SetValues(entry);
        var _event = _mapper.Map<CampaignUpdatedDomainEvent>(entry);
        entry.AddDomainEvent(_event);
        return _mapper.Map<CampaignResult>(entry);
    }
}