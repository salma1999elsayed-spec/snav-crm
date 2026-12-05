using BuildingBlocks.Core.CQRS;
using CRM.Data;
namespace CRM.Role.Features.GettingVisibleUserIds.V1;
using Microsoft.EntityFrameworkCore;

public record GetVisibleUserIds(string CurrentUserId) : IQuery<System.Collections.Generic.List<string>>;

public class GetVisibleUserIdsHandler : IQueryHandler<GetVisibleUserIds, System.Collections.Generic.List<string>>
{
    private readonly ApplicationDbContext _context;
    private readonly ILogger<GetVisibleUserIdsHandler> _logger;
    public GetVisibleUserIdsHandler(ApplicationDbContext context, ILogger<GetVisibleUserIdsHandler> logger)
    {
        _context = context;
        _logger = logger;
    }

    public async System.Threading.Tasks.Task<System.Collections.Generic.List<string>> Handle(GetVisibleUserIds request, CancellationToken cancellationToken)
    {
        // Returns the current user + everyone reporting up to them (direct + indirect), via ManagerUserId chain
        var allUsers = await _context.Set<CRM.UserManagement.Models.UserManagement>().ToListAsync(cancellationToken);

        var visible = new System.Collections.Generic.HashSet<string> { request.CurrentUserId };
        bool changed = true;
        while (changed)
        {
            changed = false;
            foreach (var u in allUsers)
            {
                if (u.UserId is not null && u.ManagerUserId is not null
                    && visible.Contains(u.ManagerUserId) && !visible.Contains(u.UserId))
                {
                    visible.Add(u.UserId);
                    changed = true;
                }
            }
        }

        return visible.ToList();
    }
}