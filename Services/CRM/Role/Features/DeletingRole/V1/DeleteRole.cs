using Ardalis.GuardClauses;
using BuildingBlocks.Core.CQRS;
using CRM.Data;
namespace CRM.Role.Features.DeletingRole.V1;
using CRM.Models;
using Microsoft.EntityFrameworkCore;

public record DeleteRole(Guid Id) : ICommand<bool>;

public class DeleteRoleHandler : ICommandHandler<DeleteRole, bool>
{
    private readonly ApplicationDbContext _context;
    private readonly ILogger<DeleteRoleHandler> _logger;
    public DeleteRoleHandler(ApplicationDbContext context, ILogger<DeleteRoleHandler> logger)
    {
        _context = context;
        _logger = logger;
    }

    public async System.Threading.Tasks.Task<bool> Handle(DeleteRole request, CancellationToken cancellationToken)
    {
        Guard.Against.Null(request, nameof(request));
        var entry = await _context.Set<CRM.Models.Role>().FirstOrDefaultAsync(x => x.Id == request.Id, cancellationToken);
        if (entry == null)
            throw new BuildingBlocks.Exceptions.NotFoundException("RECORD NOT FOUND " + request.Id);

        // The hierarchy decides record visibility and discount approvals: a role still holding users
        // or roles below it would leave them without a place in it.
        var users = await _context.Set<CRM.UserManagement.Models.UserManagement>().CountAsync(u => u.RoleId == request.Id, cancellationToken);
        if (users > 0)
            throw new BuildingBlocks.Exceptions.ServiceDomainException(
                $"{users} user{(users == 1 ? " holds" : "s hold")} this role. Give them another role first.");
        if (await _context.Set<CRM.Models.Role>().AnyAsync(r => r.ParentRoleId == request.Id, cancellationToken))
            throw new BuildingBlocks.Exceptions.ServiceDomainException("Other roles report to this one. Delete or move them first.");

        _context.Set<CRM.Models.Role>().Remove(entry);
        return true;
    }
}