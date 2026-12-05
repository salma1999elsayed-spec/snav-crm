// CRM/CampaignMember/Features/UpdatingCampaignMember/V1/UpdateCampaignMember.cs
using Ardalis.GuardClauses;
using BuildingBlocks.Core.CQRS;
using BuildingBlocks.Core.Event;
using BuildingBlocks.Web;
using FluentValidation;
using CRM.Data;
using Microsoft.EntityFrameworkCore;
namespace CRM.CampaignMember.Features.UpdatingCampaignMember.V1;

/// <summary>A member's status in its campaign: Sent, then Responded, and so on.</summary>
public record UpdateCampaignMember(Guid Id, string Status) : ICommand<CampaignMemberResult>, IInternalCommand;

public class UpdateCampaignMemberValidator : AbstractValidator<UpdateCampaignMember>
{
    public UpdateCampaignMemberValidator()
    {
        RuleFor(x => x.Id).NotEmpty();
        RuleFor(x => x.Status).NotEmpty().MaximumLength(CRM.Campaign.CampaignLinks.StatusMaxLength);
    }
}

public class UpdateCampaignMemberHandler : ICommandHandler<UpdateCampaignMember, CampaignMemberResult>
{
    private readonly ApplicationDbContext _context;
    private readonly IMapper _mapper;
    private readonly ICurrentTenantAndUserProvider _userProvider;

    public UpdateCampaignMemberHandler(ApplicationDbContext context, IMapper mapper, ICurrentTenantAndUserProvider userProvider)
    {
        _context = context;
        _mapper = mapper;
        _userProvider = userProvider;
    }

    public async System.Threading.Tasks.Task<CampaignMemberResult> Handle(UpdateCampaignMember request, CancellationToken cancellationToken)
    {
        Guard.Against.Null(request, nameof(request));
        var member = await _context.Set<CRM.Models.CampaignMember>()
            .Include(m => m.Campaign).Include(m => m.Lead).Include(m => m.Contact)
            .FirstOrDefaultAsync(m => m.Id == request.Id, cancellationToken)
            ?? throw new BuildingBlocks.Exceptions.ServiceDomainException($"Not Found Record with id({request.Id}) !");

        member.Status = request.Status.Trim();
        member.LastModified = DateTime.UtcNow;
        member.LastModifiedBy = _userProvider.GetCurrentUserId() ?? "0";
        await _context.SaveChangesAsync(cancellationToken);
        return _mapper.Map<CampaignMemberResult>(member);
    }
}
