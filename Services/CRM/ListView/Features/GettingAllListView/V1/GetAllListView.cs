using BuildingBlocks.Core.CQRS;
using CRM.Data;
namespace CRM.ListView.Features.GettingAllListView.V1;
using CRM.Models;
using Microsoft.EntityFrameworkCore;
using BuildingBlocks.Web;
public record GetAllListView(string EntityType) : IQuery<System.Collections.Generic.List<ListViewResult>>;

public class GetAllListViewHandler : IQueryHandler<GetAllListView, System.Collections.Generic.List<ListViewResult>>
{
    private readonly ApplicationDbContext _context;
    private readonly IMapper _mapper;
    private readonly ILogger<GetAllListViewHandler> _logger;
    private readonly CRM.Shared.IRecordVisibility _visibility;
    public GetAllListViewHandler(ApplicationDbContext context, IMapper mapper, ILogger<GetAllListViewHandler> logger, CRM.Shared.IRecordVisibility visibility)
    {
        _context = context;
        _mapper = mapper;
        _logger = logger;
        _visibility = visibility;
    }

    public async System.Threading.Tasks.Task<System.Collections.Generic.List<ListViewResult>> Handle(GetAllListView request, CancellationToken cancellationToken)
    {
        // Views shared with all users, plus the caller's own. Without a user only the shared ones (legacy views owned
        // by "0" never match a user).
        var currentUserId = (await _visibility.GetAsync(cancellationToken)).UserId;
        var query = _context.Set<CRM.Models.ListView>()
            .Where(x => x.EntityType == request.EntityType)
            .Where(x => x.Visibility == "AllUsers" || (currentUserId != null && x.OwnerId == currentUserId));

        var entries = await query.ToListAsync(cancellationToken);
        return entries.Select(ListViewResult.From).ToList();
    }
}