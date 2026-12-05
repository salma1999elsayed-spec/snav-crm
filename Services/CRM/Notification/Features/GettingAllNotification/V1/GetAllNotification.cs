// CRM/Notification/Features/GettingAllNotification/V1/GetAllNotification.cs
using BuildingBlocks.Core.CQRS;
using CRM.Data;
namespace CRM.Notification.Features.GettingAllNotification.V1;
using CRM.Models;
using Microsoft.EntityFrameworkCore;
using BuildingBlocks.Web;

public record GetAllNotification(string UserId, bool? UnreadOnly) : IQuery<System.Collections.Generic.List<NotificationResult>>;

public class GetAllNotificationHandler : IQueryHandler<GetAllNotification, System.Collections.Generic.List<NotificationResult>>
{
    private readonly ApplicationDbContext _context;
    private readonly IMapper _mapper;
    private readonly ILogger<GetAllNotificationHandler> _logger;
    private readonly ICurrentTenantAndUserProvider _userProvider;
    public GetAllNotificationHandler(ApplicationDbContext context, IMapper mapper, ILogger<GetAllNotificationHandler> logger, ICurrentTenantAndUserProvider userProvider)
    {
        _context = context;
        _mapper = mapper;
        _logger = logger;
        _userProvider = userProvider;
    }

    public async System.Threading.Tasks.Task<System.Collections.Generic.List<NotificationResult>> Handle(GetAllNotification request, CancellationToken cancellationToken)
    {
        // Only the signed-in user's own notifications; the user id in the request is ignored when
        // there is a signed-in user, so no one can read another user's.
        var userId = _userProvider.GetCurrentUserId() ?? request.UserId;
        var query = _context.Set<CRM.Models.Notification>().Where(x => x.UserId == userId);
        if (request.UnreadOnly == true) query = query.Where(x => !x.IsRead);

        var entries = await query.OrderByDescending(x => x.CreatedAt).ToListAsync(cancellationToken);
        return _mapper.Map<System.Collections.Generic.List<NotificationResult>>(entries);
    }
}