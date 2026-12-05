using BuildingBlocks.Core.CQRS;
using CRM.Data;
namespace CRM.Campaign.Features.GettingAllCampaign.V1;
using CRM.Models;
using Microsoft.EntityFrameworkCore;

public record GetAllCampaign(bool? ActiveOnly) : IQuery<System.Collections.Generic.List<CampaignResult>>;

public class GetAllCampaignHandler : IQueryHandler<GetAllCampaign, System.Collections.Generic.List<CampaignResult>>
{
    private readonly ApplicationDbContext _context;
    private readonly IMapper _mapper;
    private readonly ILogger<GetAllCampaignHandler> _logger;
    public GetAllCampaignHandler(ApplicationDbContext context, IMapper mapper, ILogger<GetAllCampaignHandler> logger)
    {
        _context = context;
        _mapper = mapper;
        _logger = logger;
    }

    public async System.Threading.Tasks.Task<System.Collections.Generic.List<CampaignResult>> Handle(GetAllCampaign request, CancellationToken cancellationToken)
    {
        var query = _context.Set<CRM.Models.Campaign>().AsQueryable();
        if (request.ActiveOnly == true)
            query = query.Where(x => x.IsActive);

        // Newest first, as every record list: the database order is no order at all.
        var entries = await query.OrderByDescending(x => x.CreatedAt).ToListAsync(cancellationToken);
        return _mapper.Map<System.Collections.Generic.List<CampaignResult>>(entries);
    }
}