// CRM/CaseEscalation/Features/CreatingCaseEscalation/V1/CreateCaseEscalation.cs
using Ardalis.GuardClauses;
using BuildingBlocks.Core.CQRS;
using BuildingBlocks.Core.Event;
using FluentValidation;
using CRM.Data;
using Microsoft.EntityFrameworkCore;
using CRM.Messaging;
namespace CRM.CaseEscalation.Features.CreatingCaseEscalation.V1;
using CRM.Models;
using BuildingBlocks.Web;

public record CreateCaseEscalation(Guid CaseId, string? EscalatedFrom, string? EscalatedTo, string? Reason) : ICommand<CaseEscalationResult>, IInternalCommand
{
    public Guid Id { get; init; } = Guid.NewGuid();
}
public record CaseEscalationCreatedDomainEvent(Guid Id, Guid CaseId, string? EscalatedFrom, string? EscalatedTo, string? Reason, DateTime EscalatedAt) : IDomainEvent;

public class CreateCaseEscalationValidator : AbstractValidator<CreateCaseEscalation>
{
    public CreateCaseEscalationValidator()
    {
        RuleFor(x => x.CaseId).NotEmpty();
        RuleFor(x => x.Reason).MaximumLength(1000);
    }
}

public class CreateCaseEscalationHandler : ICommandHandler<CreateCaseEscalation, CaseEscalationResult>
{
    private readonly ApplicationDbContext _context;
    private readonly ILogger<CreateCaseEscalationHandler> _logger;
    private readonly IMapper _mapper;
    private readonly ICurrentTenantAndUserProvider _userProvider;
    public CreateCaseEscalationHandler(ApplicationDbContext context, ILogger<CreateCaseEscalationHandler> logger, IMapper mapper, ICurrentTenantAndUserProvider userProvider)
    {
        _context = context;
        _logger = logger;
        _mapper = mapper;
        _userProvider = userProvider;
    }

    public async System.Threading.Tasks.Task<CaseEscalationResult> Handle(CreateCaseEscalation request, CancellationToken cancellationToken)
    {
        _logger.LogInformation("CommandHandler {Command}, Request {Request}", nameof(CreateCaseEscalation), request);
        Guard.Against.Null(request, nameof(request));

        var caseEntity = await _context.Set<CRM.Models.Case>().FindAsync(request.CaseId, cancellationToken);
        if (caseEntity is null)
            throw new BuildingBlocks.Exceptions.ConflictException($"There is NO Case with this Id ({request.CaseId})");

        if (caseEntity.Status == "Closed")
            throw new BuildingBlocks.Exceptions.ServiceDomainException("A closed case cannot be escalated. Reopen it first.");

        // Whoever escalates is recorded, unless the caller names someone (the SLA check does).
        var escalatedFrom = string.IsNullOrWhiteSpace(request.EscalatedFrom) ? _userProvider.GetCurrentUserId() : request.EscalatedFrom;
        var newEntity = new CRM.Models.CaseEscalation(request.CaseId, escalatedFrom, request.EscalatedTo, request.Reason, DateTime.UtcNow)
        { Id = request.Id };
        await _context.AddAsync(newEntity, cancellationToken);

        caseEntity.IsEscalated = true;
        caseEntity.Status = "Escalated";
        var notification = new CRM.Models.Notification(
    caseEntity.OwnerId ?? "0",
    "Case Escalated",
    $"Case '{caseEntity.Subject}' has been escalated to {request.EscalatedTo}",
    "Case",
    caseEntity.Id
);
        await _context.AddAsync(notification, cancellationToken);
        if (caseEntity.AccountId.HasValue)
        {
            var account = await _context.Set<Account>().FindAsync(caseEntity.AccountId.Value, cancellationToken);
            if (account is not null && !string.IsNullOrWhiteSpace(account.Email))
            {
                var emailEvent = new RequestForSendMailCreatedDomainEvent
                {
                    ToName = account.OwnerName,
                    ToAddress = account.Email,
                    Subject = "Case Escalated",
                    Content = $"<p>Case '{caseEntity.Subject}' has been escalated to {request.EscalatedTo}.</p><p>Reason: {request.Reason}</p>"
                };
                caseEntity.AddDomainEvent(emailEvent);
            }
        }
        await _context.SaveChangesAsync(cancellationToken);

        var _event = _mapper.Map<CaseEscalationCreatedDomainEvent>(newEntity);
        newEntity.AddDomainEvent(_event);

        return _mapper.Map<CaseEscalationResult>(newEntity);
    }
}