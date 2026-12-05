// CRM/CampaignMember/Features/GettingAllCampaignMember/V1/GetAllCampaignMember.cs
using BuildingBlocks.Core.CQRS;
using CRM.Data;
namespace CRM.CampaignMember.Features.GettingAllCampaignMember.V1;
using CRM.Models;
using Microsoft.EntityFrameworkCore;

public record GetAllCampaignMember(Guid? CampaignId, Guid? LeadId, Guid? ContactId) : IQuery<System.Collections.Generic.List<CampaignMemberResult>>;

public class GetAllCampaignMemberHandler : IQueryHandler<GetAllCampaignMember, System.Collections.Generic.List<CampaignMemberResult>>
{
    private readonly ApplicationDbContext _context;
    private readonly IMapper _mapper;
    private readonly ILogger<GetAllCampaignMemberHandler> _logger;
    public GetAllCampaignMemberHandler(ApplicationDbContext context, IMapper mapper, ILogger<GetAllCampaignMemberHandler> logger)
    {
        _context = context;
        _mapper = mapper;
        _logger = logger;
    }

    public async System.Threading.Tasks.Task<System.Collections.Generic.List<CampaignMemberResult>> Handle(GetAllCampaignMember request, CancellationToken cancellationToken)
    {
        var query = _context.Set<CRM.Models.CampaignMember>()
            .Include(x => x.Campaign)
            .Include(x => x.Lead)
            .Include(x => x.Contact)
            .AsQueryable();
        if (request.CampaignId.HasValue) query = query.Where(x => x.CampaignId == request.CampaignId.Value);
        if (request.LeadId.HasValue) query = query.Where(x => x.LeadId == request.LeadId.Value);
        if (request.ContactId.HasValue) query = query.Where(x => x.ContactId == request.ContactId.Value);

        // Newest first: a campaign's members as they joined, latest on top.
        var entries = await query.OrderByDescending(x => x.CreatedAt).ToListAsync(cancellationToken);
        return _mapper.Map<System.Collections.Generic.List<CampaignMemberResult>>(entries);
    }
}