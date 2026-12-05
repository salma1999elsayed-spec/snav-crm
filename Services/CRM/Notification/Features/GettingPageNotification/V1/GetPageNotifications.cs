using App.Grpc.Protobuf.Common.v1.DTO;
using BuildingBlocks.Core.CQRS;
using BuildingBlocks.ServiceContracts.EfHelpers;
using BuildingBlocks.Web;
using CRM.Data;
using CRM.Shared;
using Microsoft.EntityFrameworkCore;

namespace CRM.Notification.Features.GettingPageNotification.V1;

/// <summary>One page of the signed-in user's own notifications, newest first (an IsRead filter keeps the unread ones).</summary>
public record GetPageNotifications(CommonGetPageReqDto Request) : IQuery<GetPageNotificationsResult>;
public record GetPageNotificationsResult(System.Collections.Generic.List<NotificationResult> Items, CommonPageInfoResDto PageInfo);

public class GetPageNotificationsHandler : IQueryHandler<GetPageNotifications, GetPageNotificationsResult>
{
    private readonly ApplicationDbContext _context;
    private readonly IMapper _mapper;
    private readonly ISettings _settings;
    private readonly ILogger<GetPageNotificationsHandler> _logger;
    private readonly ICurrentTenantAndUserProvider _userProvider;

    public GetPageNotificationsHandler(ApplicationDbContext context, IMapper mapper, ISettings settings, ILogger<GetPageNotificationsHandler> logger, ICurrentTenantAndUserProvider userProvider)
    {
        _context = context;
        _mapper = mapper;
        _settings = settings;
        _logger = logger;
        _userProvider = userProvider;
    }

    public async System.Threading.Tasks.Task<GetPageNotificationsResult> Handle(GetPageNotifications request, CancellationToken cancellationToken)
    {
        var req = request.Request;
        // Only the signed-in user's own: a UserId filter is never trusted, so no one can read another user's.
        var userId = _userProvider.GetCurrentUserId();
        var filters = new Google.Protobuf.Collections.MapField<string, CommonPropFilterItemDto>();
        foreach (var f in req.Filters.Where(f => !string.Equals(f.Key, "UserId", StringComparison.OrdinalIgnoreCase)))
            filters.Add(f.Key, f.Value);

        var search = PagedQuery.Search(req);
        var query = _context.Set<CRM.Models.Notification>().AsNoTracking()
            .Where(x => x.UserId == userId)
            .Where(x => search == null || x.Title.Contains(search) || (x.Body != null && x.Body.Contains(search)))
            .ApplyCrmFilters<CRM.Models.Notification, Guid>(filters, _logger);
        query = req.Orders.Count > 0 ? query.ApplyOrders<CRM.Models.Notification, Guid>(req.Orders, _logger) : query.OrderByDescending(x => x.CreatedAt);

        var (rows, pageInfo) = await query.ReadPageAsync(_settings, req, cancellationToken);
        return new GetPageNotificationsResult(rows.Select(x => _mapper.Map<NotificationResult>(x)).ToList(), pageInfo);
    }
}
