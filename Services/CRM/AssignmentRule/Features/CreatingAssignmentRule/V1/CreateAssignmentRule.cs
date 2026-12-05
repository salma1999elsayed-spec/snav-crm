using Ardalis.GuardClauses;
using BuildingBlocks.Core.CQRS;
using BuildingBlocks.Core.Event;
using FluentValidation;
using CRM.Data;
namespace CRM.AssignmentRule.Features.CreatingAssignmentRule.V1;
using CRM.Models;

public record CreateAssignmentRule(string Name, string EntityType, string FieldName, string Operator, string FieldValue,
    Guid? TargetQueueId, int Priority, bool IsActive) : ICommand<AssignmentRuleResult>, IInternalCommand
{
    public Guid Id { get; init; } = Guid.NewGuid();
}

public record AssignmentRuleCreatedDomainEvent(Guid Id, string Name, string EntityType, string FieldName, string Operator, string FieldValue,
    Guid? TargetQueueId, int Priority, bool IsActive) : IDomainEvent;

public class CreateAssignmentRuleValidator : AbstractValidator<CreateAssignmentRule>
{
    public CreateAssignmentRuleValidator()
    {
        RuleFor(x => x.Name).NotEmpty().MaximumLength(100);
        RuleFor(x => x.EntityType).Equal(CRM.AssignmentRule.AssignmentRuleFields.EntityType).WithMessage("Assignment rules route leads only.");
        RuleFor(x => x.FieldName).Must(CRM.AssignmentRule.AssignmentRuleFields.IsSupportedField).WithMessage(CRM.AssignmentRule.AssignmentRuleFields.FieldMessage);
        RuleFor(x => x.Operator).Must(CRM.AssignmentRule.AssignmentRuleFields.IsSupportedOperator).WithMessage("Rules compare with Equals only.");
        RuleFor(x => x.FieldValue).NotEmpty();
        RuleFor(x => x.TargetQueueId).NotEmpty().WithMessage("A target Queue is required for the rule to route records to.");
    }
}

public class CreateAssignmentRuleHandler : ICommandHandler<CreateAssignmentRule, AssignmentRuleResult>
{
    private readonly ApplicationDbContext _context;
    private readonly ILogger<CreateAssignmentRuleHandler> _logger;
    private readonly IMapper _mapper;
    public CreateAssignmentRuleHandler(ApplicationDbContext context, ILogger<CreateAssignmentRuleHandler> logger, IMapper mapper)
    {
        _context = context;
        _logger = logger;
        _mapper = mapper;
    }

    public async System.Threading.Tasks.Task<AssignmentRuleResult> Handle(CreateAssignmentRule request, CancellationToken cancellationToken)
    {
        _logger.LogInformation("CommandHandler {Command}, Request {Request}", nameof(CreateAssignmentRule), request);
        Guard.Against.Null(request, nameof(request));

        var newEntity = new CRM.Models.AssignmentRule(request.Name, request.EntityType, request.FieldName, request.Operator,
            request.FieldValue, request.TargetQueueId, request.Priority, request.IsActive)
        { Id = request.Id };
        var entry = (await _context.AddAsync(newEntity, cancellationToken)).Entity;
        var _event = _mapper.Map<AssignmentRuleCreatedDomainEvent>(entry);
        entry.AddDomainEvent(_event);

        return _mapper.Map<AssignmentRuleResult>(entry);
    }
}