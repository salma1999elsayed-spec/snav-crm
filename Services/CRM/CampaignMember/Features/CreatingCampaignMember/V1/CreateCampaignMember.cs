// CRM/CampaignMember/Features/CreatingCampaignMember/V1/CreateCampaignMember.cs
using Ardalis.GuardClauses;
using BuildingBlocks.Core.CQRS;
using BuildingBlocks.Core.Event;
using FluentValidation;
using CRM.Data;
using BuildingBlocks.Web;
using Microsoft.EntityFrameworkCore;
namespace CRM.CampaignMember.Features.CreatingCampaignMember.V1;
using CRM.Models;

public record CreateCampaignMember(Guid CampaignId, Guid? LeadId, Guid? ContactId, string Status) : ICommand<CampaignMemberResult>, IInternalCommand
{
    public Guid Id { get; init; } = Guid.NewGuid();
}

public record CampaignMemberCreatedDomainEvent(Guid Id, Guid CampaignId, Guid? LeadId, Guid? ContactId, string Status) : IDomainEvent;

public class CreateCampaignMemberValidator : AbstractValidator<CreateCampaignMember>
{
    public CreateCampaignMemberValidator()
    {
        RuleFor(x => x.CampaignId).NotEmpty();
        RuleFor(x => x)
            .Must(x => x.LeadId.HasValue != x.ContactId.HasValue)
            .WithMessage("A campaign member is either a Lead or a Contact.");
        RuleFor(x => x.Status).NotEmpty().MaximumLength(CRM.Campaign.CampaignLinks.StatusMaxLength);
    }
}

public class CreateCampaignMemberHandler : ICommandHandler<CreateCampaignMember, CampaignMemberResult>
{
    private readonly ApplicationDbContext _context;
    private readonly ILogger<CreateCampaignMemberHandler> _logger;
    private readonly IMapper _mapper;
    private readonly ICurrentTenantAndUserProvider _userProvider;
    public CreateCampaignMemberHandler(ApplicationDbContext context, ILogger<CreateCampaignMemberHandler> logger, IMapper mapper, ICurrentTenantAndUserProvider userProvider)
    {
        _context = context;
        _logger = logger;
        _mapper = mapper;
        _userProvider = userProvider;
    }

    public async System.Threading.Tasks.Task<CampaignMemberResult> Handle(CreateCampaignMember request, CancellationToken cancellationToken)
    {
        _logger.LogInformation("CommandHandler {Command}, Request {Request}", nameof(CreateCampaignMember), request);
        Guard.Against.Null(request, nameof(request));

        var campaign = await _context.Set<CRM.Models.Campaign>().AsNoTracking()
            .Where(x => x.Id == request.CampaignId).Select(x => new { x.Status }).FirstOrDefaultAsync(cancellationToken);
        if (campaign is null)
            throw new BuildingBlocks.Exceptions.ConflictException($"There is NO Campaign with this Id ({request.CampaignId})");

        // An aborted or completed campaign takes no new members.
        if (!CRM.Campaign.CampaignLinks.AcceptsMembers(campaign.Status))
            throw new BuildingBlocks.Exceptions.ConflictException($"This campaign is {campaign.Status}, so it takes no new members.");

        // A converted lead is read-only; its contact is the member now (conversion moved it there).
        if (request.LeadId.HasValue && await _context.Set<CRM.Models.Lead>().AnyAsync(l => l.Id == request.LeadId && l.IsConverted, cancellationToken))
            throw new BuildingBlocks.Exceptions.ConflictException("This lead has been converted. Add the contact it became to the campaign instead.");

        var duplicate = await _context.Set<CRM.Models.CampaignMember>().AnyAsync(x =>
            x.CampaignId == request.CampaignId && x.LeadId == request.LeadId && x.ContactId == request.ContactId, cancellationToken);
        if (duplicate)
            throw new Exceptions.CampaignMemberAlreadyExistsException();

        var user = _userProvider.GetCurrentUserId() ?? "0";
        var newEntity = new CRM.Models.CampaignMember(request.CampaignId, request.LeadId, request.ContactId, request.Status.Trim())
        {
            Id = request.Id,
            CreatedAt = DateTime.UtcNow,
            CreatedBy = user,
            LastModified = DateTime.UtcNow,
            LastModifiedBy = user,
        };
        var entry = (await _context.AddAsync(newEntity, cancellationToken)).Entity;
        await _context.SaveChangesAsync(cancellationToken);
        // The response names the campaign and the member, as the list does.
        await _context.Entry(entry).Reference(m => m.Campaign).LoadAsync(cancellationToken);
        if (entry.LeadId.HasValue) await _context.Entry(entry).Reference(m => m.Lead).LoadAsync(cancellationToken);
        if (entry.ContactId.HasValue) await _context.Entry(entry).Reference(m => m.Contact).LoadAsync(cancellationToken);
        var _event = _mapper.Map<CampaignMemberCreatedDomainEvent>(entry);
        entry.AddDomainEvent(_event);

        return _mapper.Map<CampaignMemberResult>(entry);
    }
}