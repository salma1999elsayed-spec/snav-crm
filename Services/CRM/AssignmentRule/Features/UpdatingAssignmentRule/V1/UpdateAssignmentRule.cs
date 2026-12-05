using Ardalis.GuardClauses;
using BuildingBlocks.Core.CQRS;
using BuildingBlocks.Core.Event;
using CRM.Data;
using FluentValidation;
namespace CRM.AssignmentRule.Features.UpdatingAssignmentRule.V1;
using CRM.Models;

public record UpdateAssignmentRule(Guid Id, string Name, string FieldName, string Operator, string FieldValue,
    Guid? TargetQueueId, int Priority, bool IsActive) : ICommand<AssignmentRuleResult>, IInternalCommand;
public record AssignmentRuleUpdatedDomainEvent(Guid Id, string Name, string EntityType, string FieldName, string Operator, string FieldValue,
    Guid? TargetQueueId, int Priority, bool IsActive) : IDomainEvent;

public class UpdateAssignmentRuleValidator : AbstractValidator<UpdateAssignmentRule>
{
    public UpdateAssignmentRuleValidator()
    {
        RuleFor(x => x.Id).NotEmpty();
        RuleFor(x => x.Name).NotEmpty().MaximumLength(100);
        RuleFor(x => x.FieldName).Must(CRM.AssignmentRule.AssignmentRuleFields.IsSupportedField).WithMessage(CRM.AssignmentRule.AssignmentRuleFields.FieldMessage);
        RuleFor(x => x.Operator).Must(CRM.AssignmentRule.AssignmentRuleFields.IsSupportedOperator).WithMessage("Rules compare with Equals only.");
        RuleFor(x => x.FieldValue).NotEmpty();
        RuleFor(x => x.TargetQueueId).NotEmpty().WithMessage("A target Queue is required for the rule to route records to.");
    }
}

public class UpdateAssignmentRuleHandler : ICommandHandler<UpdateAssignmentRule, AssignmentRuleResult>
{
    private readonly ApplicationDbContext _context;
    private readonly ILogger<UpdateAssignmentRuleHandler> _logger;
    private readonly IMapper _mapper;
    public UpdateAssignmentRuleHandler(ApplicationDbContext context, ILogger<UpdateAssignmentRuleHandler> logger, IMapper mapper)
    {
        _context = context;
        _logger = logger;
        _mapper = mapper;
    }

    public async System.Threading.Tasks.Task<AssignmentRuleResult> Handle(UpdateAssignmentRule request, CancellationToken cancellationToken)
    {
        Guard.Against.Null(request, nameof(request));
        var exist = await _context.Set<CRM.Models.AssignmentRule>().FindAsync(request.Id, cancellationToken);
        if (exist is null)
            throw new BuildingBlocks.Exceptions.ServiceDomainException($"Not Found Record with id({request.Id}) !");

        var entry = exist with
        {
            Name = request.Name,
            FieldName = request.FieldName,
            Operator = request.Operator,
            FieldValue = request.FieldValue,
            TargetQueueId = request.TargetQueueId,
            Priority = request.Priority,
            IsActive = request.IsActive
        };
        _context.Entry(exist).CurrentValues.SetValues(entry);
        var _event = _mapper.Map<AssignmentRuleUpdatedDomainEvent>(entry);
        entry.AddDomainEvent(_event);
        return _mapper.Map<AssignmentRuleResult>(entry);
    }
}