// CRM/EmailMessage/Features/CreatingEmailMessage/V1/CreateEmailMessage.cs
using Ardalis.GuardClauses;
using BuildingBlocks.Core.CQRS;
using BuildingBlocks.Core.Event;
using FluentValidation;
using CRM.Data;
namespace CRM.EmailMessage.Features.CreatingEmailMessage.V1;
using CRM.Models;
using BuildingBlocks.Web;

public record CreateEmailMessage(string Subject, string? Body, string? FromAddress, string? ToAddress, string? CcAddress,
    Guid? LeadId, Guid? ContactId, Guid? AccountId, Guid? OpportunityId, Guid? ParentTaskId = null) : ICommand<EmailMessageResult>, IInternalCommand
{
    public Guid Id { get; init; } = Guid.NewGuid();
}

public record EmailMessageCreatedDomainEvent(Guid Id, string Subject, string? Body, string? FromAddress, string? ToAddress, string? CcAddress,
    string Status, Guid? LeadId, Guid? ContactId, Guid? AccountId, Guid? OpportunityId) : IDomainEvent;

public class CreateEmailMessageValidator : AbstractValidator<CreateEmailMessage>
{
    public CreateEmailMessageValidator()
    {
        RuleFor(x => x.Subject).NotEmpty().MaximumLength(250);
        RuleFor(x => x.ToAddress).NotEmpty().WithMessage("Recipient address is required.");
        RuleFor(x => x)
            .Must(x => x.LeadId.HasValue || x.ContactId.HasValue || x.AccountId.HasValue || x.OpportunityId.HasValue)
            .WithMessage("The email must be linked to at least one record (Lead, Contact, Account, or Opportunity).");
    }
}

public class CreateEmailMessageHandler : ICommandHandler<CreateEmailMessage, EmailMessageResult>
{
    private readonly ApplicationDbContext _context;
    private readonly ILogger<CreateEmailMessageHandler> _logger;
    private readonly IMapper _mapper;
    private readonly ICurrentTenantAndUserProvider _userProvider;
    public CreateEmailMessageHandler(ApplicationDbContext context, ILogger<CreateEmailMessageHandler> logger, IMapper mapper, ICurrentTenantAndUserProvider userProvider)
    {
        _context = context;
        _logger = logger;
        _mapper = mapper;
        _userProvider = userProvider;
    }

    public async System.Threading.Tasks.Task<EmailMessageResult> Handle(CreateEmailMessage request, CancellationToken cancellationToken)
    {
        _logger.LogInformation("CommandHandler {Command}, Request {Request}", nameof(CreateEmailMessage), request);
        Guard.Against.Null(request, nameof(request));

        // NOTE: no live SMTP/SendGrid integration yet — this records the email as "Sent" (metadata only).
        // Once a real email gateway is wired in, this Status should start as "Draft" or "Sending" and update after the gateway call succeeds/fails.
        // The sender is the signed-in user unless the caller names another address.
        var fromAddress = string.IsNullOrWhiteSpace(request.FromAddress) ? _userProvider.GetCurrentUserEmailOrGhost() : request.FromAddress;
        var newEntity = new CRM.Models.EmailMessage(request.Subject, request.Body, fromAddress, request.ToAddress, request.CcAddress,
            "Sent", DateTime.UtcNow, request.LeadId, request.ContactId, request.AccountId, request.OpportunityId)
        { Id = request.Id };
        newEntity.ParentTaskId = await CRM.Task.ActivityThreads.ParentOrNullAsync(_context, request.ParentTaskId, newEntity.Id, cancellationToken);
        // On a contact or opportunity it is the account's too; on a converted lead, what the lead became's.
        var links = await CRM.Task.ActivityLinks.CompleteAsync(_context, new CRM.Task.ActivityRecordLinks(newEntity.LeadId, newEntity.ContactId, newEntity.AccountId, newEntity.OpportunityId), cancellationToken);
        (newEntity.LeadId, newEntity.ContactId, newEntity.AccountId, newEntity.OpportunityId) = (links.LeadId, links.ContactId, links.AccountId, links.OpportunityId);

        var entry = (await _context.AddAsync(newEntity, cancellationToken)).Entity;
        var _event = _mapper.Map<EmailMessageCreatedDomainEvent>(entry);
        entry.AddDomainEvent(_event);

        return _mapper.Map<EmailMessageResult>(entry);
    }
}