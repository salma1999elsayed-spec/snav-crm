using Ardalis.GuardClauses;
using BuildingBlocks.Core.CQRS;
using BuildingBlocks.Core.Event;
using FluentValidation;
using CRM.Data;
using Microsoft.EntityFrameworkCore;
namespace CRM.LabelAssignment.Features.CreatingLabelAssignment.V1;
using CRM.Models;

public record CreateLabelAssignment(Guid LabelId, Guid? LeadId, Guid? ContactId, Guid? AccountId, Guid? OpportunityId) : ICommand<LabelAssignmentResult>, IInternalCommand
{
    public Guid Id { get; init; } = Guid.NewGuid();
}

public record LabelAssignmentCreatedDomainEvent(Guid Id, Guid LabelId, Guid? LeadId, Guid? ContactId, Guid? AccountId, Guid? OpportunityId) : IDomainEvent;

public class CreateLabelAssignmentValidator : AbstractValidator<CreateLabelAssignment>
{
    public CreateLabelAssignmentValidator()
    {
        RuleFor(x => x.LabelId).NotEmpty();
        RuleFor(x => x)
            .Must(x => x.LeadId.HasValue || x.ContactId.HasValue || x.AccountId.HasValue || x.OpportunityId.HasValue)
            .WithMessage("LabelAssignment must be linked to at least one record.");
    }
}

public class CreateLabelAssignmentHandler : ICommandHandler<CreateLabelAssignment, LabelAssignmentResult>
{
    private readonly ApplicationDbContext _context;
    private readonly ILogger<CreateLabelAssignmentHandler> _logger;
    private readonly IMapper _mapper;
    public CreateLabelAssignmentHandler(ApplicationDbContext context, ILogger<CreateLabelAssignmentHandler> logger, IMapper mapper)
    {
        _context = context;
        _logger = logger;
        _mapper = mapper;
    }

    public async System.Threading.Tasks.Task<LabelAssignmentResult> Handle(CreateLabelAssignment request, CancellationToken cancellationToken)
    {
        _logger.LogInformation("CommandHandler {Command}, Request {Request}", nameof(CreateLabelAssignment), request);
        Guard.Against.Null(request, nameof(request));

        var labelExists = await _context.Set<CRM.Models.Label>().AnyAsync(x => x.Id == request.LabelId, cancellationToken);
        if (!labelExists)
            throw new BuildingBlocks.Exceptions.ConflictException($"There is NO Label with this Id ({request.LabelId})");
        await CRM.LabelAssignment.ConvertedLeadLabels.EnsureNotConvertedAsync(_context, request.LeadId, cancellationToken);

        var duplicate = await _context.Set<CRM.Models.LabelAssignment>().AnyAsync(x =>
            x.LabelId == request.LabelId &&
            x.LeadId == request.LeadId &&
            x.ContactId == request.ContactId &&
            x.AccountId == request.AccountId &&
            x.OpportunityId == request.OpportunityId, cancellationToken);
        if (duplicate)
            throw new Exceptions.LabelAssignmentAlreadyExistsException();

        var newEntity = new CRM.Models.LabelAssignment(request.LabelId, request.LeadId, request.ContactId, request.AccountId, request.OpportunityId)
        {
            Id = request.Id
        };
        var entry = (await _context.AddAsync(newEntity, cancellationToken)).Entity;
        var _event = _mapper.Map<LabelAssignmentCreatedDomainEvent>(entry);
        entry.AddDomainEvent(_event);

        return _mapper.Map<LabelAssignmentResult>(entry);
    }
}