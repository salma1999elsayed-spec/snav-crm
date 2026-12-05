// CRM/Notification/Features/GettingUnreadNotificationCount/V1/GetUnreadNotificationCount.cs
using BuildingBlocks.Core.CQRS;
using CRM.Data;
namespace CRM.Notification.Features.GettingUnreadNotificationCount.V1;
using CRM.Models;
using Microsoft.EntityFrameworkCore;
using BuildingBlocks.Web;

public record GetUnreadNotificationCount(string UserId) : IQuery<int>;

public class GetUnreadNotificationCountHandler : IQueryHandler<GetUnreadNotificationCount, int>
{
    private readonly ApplicationDbContext _context;
    private readonly ILogger<GetUnreadNotificationCountHandler> _logger;
    private readonly ICurrentTenantAndUserProvider _userProvider;
    public GetUnreadNotificationCountHandler(ApplicationDbContext context, ILogger<GetUnreadNotificationCountHandler> logger, ICurrentTenantAndUserProvider userProvider)
    {
        _context = context;
        _logger = logger;
        _userProvider = userProvider;
    }

    public async System.Threading.Tasks.Task<int> Handle(GetUnreadNotificationCount request, CancellationToken cancellationToken)
    {
        // The signed-in user's own count, whatever user id the request names.
        var userId = _userProvider.GetCurrentUserId() ?? request.UserId;
        return await _context.Set<CRM.Models.Notification>()
            .Where(x => x.UserId == userId && !x.IsRead)
            .CountAsync(cancellationToken);
    }
}