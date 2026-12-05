using BuildingBlocks.Core.CQRS;
using CRM.Data;
namespace CRM.Attachment.Features.GettingAllAttachment.V1;
using CRM.Models;
using Microsoft.EntityFrameworkCore;

public record GetAllAttachment(Guid? LeadId, Guid? ContactId, Guid? AccountId, Guid? OpportunityId, Guid? ActivityId,
    Guid? CampaignId = null, Guid? CaseId = null)
    : IQuery<System.Collections.Generic.List<AttachmentResult>>;

/// <summary>A record's files, newest first. The file bytes are left out: they are downloaded one at a time.</summary>
public class GetAllAttachmentHandler : IQueryHandler<GetAllAttachment, System.Collections.Generic.List<AttachmentResult>>
{
    private readonly ApplicationDbContext _context;
    public GetAllAttachmentHandler(ApplicationDbContext context)
    {
        _context = context;
    }

    public async System.Threading.Tasks.Task<System.Collections.Generic.List<AttachmentResult>> Handle(GetAllAttachment request, CancellationToken cancellationToken)
    {
        // Without a record every file in the tenant would come back.
        if (!request.LeadId.HasValue && !request.ContactId.HasValue && !request.AccountId.HasValue && !request.OpportunityId.HasValue
            && !request.ActivityId.HasValue && !request.CampaignId.HasValue && !request.CaseId.HasValue)
            return new();

        var query = _context.Set<CRM.Models.Attachment>().AsQueryable();
        if (request.LeadId.HasValue) query = query.Where(x => x.LeadId == request.LeadId.Value);
        if (request.ContactId.HasValue) query = query.Where(x => x.ContactId == request.ContactId.Value);
        if (request.AccountId.HasValue) query = query.Where(x => x.AccountId == request.AccountId.Value);
        if (request.OpportunityId.HasValue) query = query.Where(x => x.OpportunityId == request.OpportunityId.Value);
        if (request.ActivityId.HasValue) query = query.Where(x => x.ActivityId == request.ActivityId.Value);
        if (request.CampaignId.HasValue) query = query.Where(x => x.CampaignId == request.CampaignId.Value);
        if (request.CaseId.HasValue) query = query.Where(x => x.CaseId == request.CaseId.Value);

        return await query.OrderByDescending(a => a.CreatedAt).Select(AttachmentProjection.WithoutContent).ToListAsync(cancellationToken);
    }
}
