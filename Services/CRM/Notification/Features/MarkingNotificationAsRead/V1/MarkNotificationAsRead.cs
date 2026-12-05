// CRM/Notification/Features/MarkingNotificationAsRead/V1/MarkNotificationAsRead.cs
using Ardalis.GuardClauses;
using BuildingBlocks.Core.CQRS;
using CRM.Data;
namespace CRM.Notification.Features.MarkingNotificationAsRead.V1;
using CRM.Models;
using Microsoft.EntityFrameworkCore;
using BuildingBlocks.Web;

public record MarkNotificationAsRead(Guid Id) : ICommand<bool>;

public class MarkNotificationAsReadHandler : ICommandHandler<MarkNotificationAsRead, bool>
{
    private readonly ApplicationDbContext _context;
    private readonly ILogger<MarkNotificationAsReadHandler> _logger;
    private readonly ICurrentTenantAndUserProvider _userProvider;
    public MarkNotificationAsReadHandler(ApplicationDbContext context, ILogger<MarkNotificationAsReadHandler> logger, ICurrentTenantAndUserProvider userProvider)
    {
        _context = context;
        _logger = logger;
        _userProvider = userProvider;
    }

    public async System.Threading.Tasks.Task<bool> Handle(MarkNotificationAsRead request, CancellationToken cancellationToken)
    {
        Guard.Against.Null(request, nameof(request));
        var entry = await _context.Set<CRM.Models.Notification>().FindAsync(request.Id, cancellationToken);
        if (entry == null)
            throw new BuildingBlocks.Exceptions.NotFoundException("RECORD NOT FOUND " + request.Id);

        var userId = _userProvider.GetCurrentUserId();
        if (userId != null && entry.UserId != userId)
            throw new BuildingBlocks.Exceptions.CustomForbiddenException("This notification belongs to another user.");

        entry.IsRead = true;
        await _context.SaveChangesAsync(cancellationToken);
        return true;
    }
}