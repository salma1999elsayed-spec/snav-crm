using App.Grpc.Protobuf.Common.v1.DTO;
using BuildingBlocks.Core.CQRS;
using BuildingBlocks.ServiceContracts.EfHelpers;
using CRM.Data;
using CRM.Shared;
using Microsoft.EntityFrameworkCore;

namespace CRM.CampaignMember.Features.GettingPageCampaignMember.V1;

/// <summary>One page of campaign members (of a campaign, a lead or a contact), searched by the member name or status.</summary>
public record GetPageCampaignMembers(CommonGetPageReqDto Request) : IQuery<GetPageCampaignMembersResult>;
public record GetPageCampaignMembersResult(System.Collections.Generic.List<CampaignMemberResult> Items, CommonPageInfoResDto PageInfo);

public class GetPageCampaignMembersHandler : IQueryHandler<GetPageCampaignMembers, GetPageCampaignMembersResult>
{
    private readonly ApplicationDbContext _context;
    private readonly IMapper _mapper;
    private readonly ISettings _settings;
    private readonly ILogger<GetPageCampaignMembersHandler> _logger;

    public GetPageCampaignMembersHandler(ApplicationDbContext context, IMapper mapper, ISettings settings, ILogger<GetPageCampaignMembersHandler> logger)
    {
        _context = context;
        _mapper = mapper;
        _settings = settings;
        _logger = logger;
    }

    public async System.Threading.Tasks.Task<GetPageCampaignMembersResult> Handle(GetPageCampaignMembers request, CancellationToken cancellationToken)
    {
        var req = request.Request;
        var search = PagedQuery.Search(req);
        var query = _context.Set<CRM.Models.CampaignMember>().AsNoTracking()
            .Include(x => x.Campaign)
            .Include(x => x.Lead)
            .Include(x => x.Contact)
            .Where(x => search == null || x.Status.Contains(search) || (x.Lead != null && (x.Lead.FirstName.Contains(search) || x.Lead.LastName.Contains(search))) || (x.Contact != null && x.Contact.FullName != null && x.Contact.FullName.Contains(search)) || x.Campaign.Name.Contains(search))
            .ApplyCrmFilters<CRM.Models.CampaignMember, Guid>(req.Filters, _logger);
        query = req.Orders.Count > 0 ? query.ApplyOrders<CRM.Models.CampaignMember, Guid>(req.Orders, _logger) : query.OrderByDescending(x => x.CreatedAt);
        var (rows, pageInfo) = await query.ReadPageAsync(_settings, req, cancellationToken);
        return new GetPageCampaignMembersResult(rows.Select(x => _mapper.Map<CampaignMemberResult>(x)).ToList(), pageInfo);
    }
}
