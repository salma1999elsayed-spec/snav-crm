using Ardalis.GuardClauses;
using BuildingBlocks.Core.CQRS;
using BuildingBlocks.Core.Event;
using FluentValidation;
using CRM.Data;
namespace CRM.Attachment.Features.CreatingAttachment.V1;
using CRM.Models;

public record CreateAttachment(string FileName, string FileUrl, long? FileSize, string? ContentType, string? Description,
    Guid? LeadId, Guid? ContactId, Guid? AccountId, Guid? OpportunityId, Guid? ActivityId,
    Guid? CampaignId = null, Guid? CaseId = null, byte[]? Content = null) : ICommand<AttachmentResult>, IInternalCommand
{
    public Guid Id { get; init; } = Guid.NewGuid();
}

public record AttachmentCreatedDomainEvent(Guid Id, string FileName, string FileUrl, long? FileSize, string? ContentType, string? Description,
    Guid? LeadId, Guid? ContactId, Guid? AccountId, Guid? OpportunityId, Guid? ActivityId) : IDomainEvent;

public class CreateAttachmentValidator : AbstractValidator<CreateAttachment>
{
    public CreateAttachmentValidator()
    {
        RuleFor(x => x.FileName).NotEmpty().MaximumLength(255);
        // A link, or the file itself kept on the server.
        RuleFor(x => x.FileUrl).NotEmpty().MaximumLength(1000).When(x => x.Content is not { Length: > 0 });
        RuleFor(x => x.Content!.Length).LessThanOrEqualTo(AttachmentLimits.MaxContentBytes)
            .WithMessage("A file can be at most 3 MB.").When(x => x.Content is not null);
        RuleFor(x => x)
            .Must(x => x.LeadId.HasValue || x.ContactId.HasValue || x.AccountId.HasValue || x.OpportunityId.HasValue || x.ActivityId.HasValue
                || x.CampaignId.HasValue || x.CaseId.HasValue)
            .WithMessage("Attachment must be linked to at least one record (Lead, Contact, Account, Opportunity, Activity, Campaign or Case).");
    }
}

public class CreateAttachmentHandler : ICommandHandler<CreateAttachment, AttachmentResult>
{
    private readonly ApplicationDbContext _context;
    private readonly ILogger<CreateAttachmentHandler> _logger;
    private readonly IMapper _mapper;
    private readonly BuildingBlocks.Web.ICurrentTenantAndUserProvider _userProvider;
    public CreateAttachmentHandler(ApplicationDbContext context, ILogger<CreateAttachmentHandler> logger, IMapper mapper,
        BuildingBlocks.Web.ICurrentTenantAndUserProvider userProvider)
    {
        _context = context;
        _logger = logger;
        _mapper = mapper;
        _userProvider = userProvider;
    }

    public async System.Threading.Tasks.Task<AttachmentResult> Handle(CreateAttachment request, CancellationToken cancellationToken)
    {
        // Not the whole request: it can carry the file itself.
        _logger.LogInformation("CommandHandler {Command}, FileName {FileName}", nameof(CreateAttachment), request.FileName);
        Guard.Against.Null(request, nameof(request));

        var hasContent = request.Content is { Length: > 0 };
        var newEntity = new CRM.Models.Attachment(request.FileName, hasContent ? "" : request.FileUrl,
            hasContent ? request.Content!.LongLength : request.FileSize, request.ContentType, request.Description,
            request.LeadId, request.ContactId, request.AccountId, request.OpportunityId, request.ActivityId)
        {
            Id = request.Id,
            CampaignId = request.CampaignId,
            CaseId = request.CaseId,
            Content = hasContent ? request.Content : null,
            CreatedBy = _userProvider.GetCurrentUserId() ?? "0",
        };
        var entry = (await _context.AddAsync(newEntity, cancellationToken)).Entity;
        var _event = _mapper.Map<AttachmentCreatedDomainEvent>(entry);
        entry.AddDomainEvent(_event);

        return AttachmentResult.From(entry, hasContent);
    }
}