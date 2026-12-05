// CRM/Task/Features/LoggingACall/V1/LogACall.cs
using Ardalis.GuardClauses;
using BuildingBlocks.Core.CQRS;
using BuildingBlocks.Core.Event;
using FluentValidation;
using CRM.Data;
namespace CRM.Task.Features.LoggingACall.V1;
using BuildingBlocks.Web;
using CRM.Models;

public record LogACall(string Description, string? CallDisposition, Guid? LeadId, Guid? ContactId, Guid? AccountId, Guid? OpportunityId)
    : ICommand<LogACallResult>, IInternalCommand
{
    public Guid Id { get; init; } = Guid.NewGuid();
}

public record LogACallResult(Guid Id, string Description, string? CallDisposition, string Status, DateTime? CompletedDateTime,
    Guid? LeadId, Guid? ContactId, Guid? AccountId, Guid? OpportunityId);

public record CallLoggedDomainEvent(Guid Id, string Description, string? CallDisposition, string Status,
    Guid? LeadId, Guid? ContactId, Guid? AccountId, Guid? OpportunityId) : IDomainEvent;

public class LogACallValidator : AbstractValidator<LogACall>
{
    public LogACallValidator()
    {
        RuleFor(x => x.Description).NotEmpty().MaximumLength(500);
        RuleFor(x => x)
            .Must(x => x.LeadId.HasValue || x.ContactId.HasValue || x.AccountId.HasValue || x.OpportunityId.HasValue)
            .WithMessage("The call must be linked to at least one record (Lead, Contact, Account, or Opportunity).");
    }
}

public class LogACallHandler : ICommandHandler<LogACall, LogACallResult>
{
    private readonly ApplicationDbContext _context;
    private readonly ILogger<LogACallHandler> _logger;
    private readonly IMapper _mapper;
    private readonly ICurrentTenantAndUserProvider _userProvider;
    public LogACallHandler(ApplicationDbContext context, ILogger<LogACallHandler> logger, IMapper mapper, ICurrentTenantAndUserProvider userProvider)
    {
        _context = context;
        _logger = logger;
        _mapper = mapper;
        _userProvider = userProvider;
    }

    public async System.Threading.Tasks.Task<LogACallResult> Handle(LogACall request, CancellationToken cancellationToken)
    {
        _logger.LogInformation("CommandHandler {Command}, Request {Request}", nameof(LogACall), request);
        Guard.Against.Null(request, nameof(request));

        var now = DateTime.UtcNow;
        var newEntity = new CRM.Models.Task
        {
            Id = request.Id,
            Description = request.Description,
            CallDisposition = request.CallDisposition,
            // A logged call took place: Completed, dated now, and the caller's.
            Status = "Completed",
            CompletedDateTime = now,
            DeliveryDate = now,
            AssignedTo = _userProvider.GetCurrentUserId(),
            LeadId = request.LeadId,
            ContactId = request.ContactId,
            AccountId = request.AccountId,
            OpportunityId = request.OpportunityId,
            LastModified = now,
            CreatedBy = _userProvider.GetCurrentUserId() ?? "0",
            LastModifiedBy = _userProvider.GetCurrentUserId() ?? "0"
        };

        // On a contact or opportunity it is the account's too; on a converted lead, what the lead became's.
        var links = await ActivityLinks.CompleteAsync(_context, new ActivityRecordLinks(newEntity.LeadId, newEntity.ContactId, newEntity.AccountId, newEntity.OpportunityId), cancellationToken);
        (newEntity.LeadId, newEntity.ContactId, newEntity.AccountId, newEntity.OpportunityId) = (links.LeadId, links.ContactId, links.AccountId, links.OpportunityId);
        var entry = (await _context.AddAsync(newEntity, cancellationToken)).Entity;
        await _context.SaveChangesAsync(cancellationToken);

        var _event = _mapper.Map<CallLoggedDomainEvent>(entry);
        entry.AddDomainEvent(_event);

        return _mapper.Map<LogACallResult>(entry);
    }
}