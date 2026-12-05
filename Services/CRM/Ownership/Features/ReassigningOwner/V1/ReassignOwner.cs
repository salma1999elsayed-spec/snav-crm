using System.Linq.Expressions;
using BuildingBlocks.Core.CQRS;
using BuildingBlocks.Core.Model;
using BuildingBlocks.Exceptions;
using CRM.Data;
using CRM.Shared;
using FluentValidation;
using Microsoft.EntityFrameworkCore;

namespace CRM.Ownership.Features.ReassigningOwner.V1;

/// <summary>Hands an owned record (Accounts, Contacts, Leads, Opportunitys) to another user.</summary>
public record ReassignOwner(string EntityType, Guid Id, string OwnerId) : ICommand<OwnerResult>;

/// <summary>The record's owner before and after the change.</summary>
public record OwnerResult(string EntityType, Guid Id, string? PreviousOwnerId, string OwnerId);

public class ReassignOwnerValidator : AbstractValidator<ReassignOwner>
{
    public static readonly string[] EntityTypes = { "Accounts", "Contacts", "Leads", "Opportunitys" };

    public ReassignOwnerValidator()
    {
        RuleFor(x => x.EntityType).Must(t => EntityTypes.Contains(t))
            .WithMessage($"EntityType must be one of: {string.Join(", ", EntityTypes)}.");
        RuleFor(x => x.Id).NotEmpty();
        RuleFor(x => x.OwnerId).NotEmpty().MaximumLength(250)
            .Must(VisibleOwners.IsRealUserId).WithMessage("OwnerId must be a real user id.");
    }
}

/// <remarks>
/// Who may reassign: a CRM admin, any record to any user of the tenant; anyone else, only records their team owns
/// (themselves, their reports, their department), and only to someone in that team. A record the caller cannot see
/// is reported as not found, so this does not reveal other teams' records.
/// </remarks>
public class ReassignOwnerHandler : ICommandHandler<ReassignOwner, OwnerResult>
{
    private readonly ApplicationDbContext _context;
    private readonly IRecordVisibility _visibility;

    public ReassignOwnerHandler(ApplicationDbContext context, IRecordVisibility visibility)
    {
        _context = context;
        _visibility = visibility;
    }

    public async System.Threading.Tasks.Task<OwnerResult> Handle(ReassignOwner request, CancellationToken cancellationToken)
    {
        var visible = await _visibility.GetAsync(cancellationToken);
        if (visible.UserId is null)
        {
            throw new UnauthorizedException("A signed-in user is required to reassign a record.");
        }

        IHasOwner? record = request.EntityType switch
        {
            "Accounts" => (IHasOwner?)await FindVisibleAsync<CRM.Models.Account>(request.Id, visible, a => a.ErpId != null, cancellationToken),
            "Contacts" => (IHasOwner?)await FindVisibleAsync<CRM.Models.Contact>(request.Id, visible, c => c.ErpId != null, cancellationToken),
            "Leads" => (IHasOwner?)await FindVisibleAsync<CRM.Models.Lead>(request.Id, visible, null, cancellationToken),
            "Opportunitys" => (IHasOwner?)await FindVisibleAsync<CRM.Models.Opportunity>(request.Id, visible, null, cancellationToken),
            _ => throw new BadRequestException($"Records of type '{request.EntityType}' have no owner."),
        } ?? throw new NotFoundException($"No {request.EntityType} record with id {request.Id}.");

        var newOwner = request.OwnerId.Trim();
        if (!visible.All)
        {
            // Visible through a shared-with-everyone exception (ERP rows) is not the same as owned by the team.
            if (!InTeam(visible, record.OwnerId))
            {
                throw new CustomForbiddenException("Only the owner's team or an admin can reassign this record.");
            }
            if (!InTeam(visible, newOwner))
            {
                throw new CustomForbiddenException("You can only hand a record to yourself or a member of your team.");
            }
        }
        else if (!await _context.Set<CRM.UserManagement.Models.UserManagement>().AsNoTracking()
                     .AnyAsync(u => u.UserId == newOwner, cancellationToken))
        {
            throw new BadRequestException($"User {newOwner} is not a user of this tenant.");
        }

        var previous = record.OwnerId;
        record.OwnerId = newOwner; // saved by the command transaction
        return new OwnerResult(request.EntityType, request.Id, previous, newOwner);
    }

    private static bool InTeam(VisibleOwners visible, string? userId) =>
        userId is not null && visible.UserIds.Contains(userId, StringComparer.OrdinalIgnoreCase);

    private System.Threading.Tasks.Task<T?> FindVisibleAsync<T>(Guid id, VisibleOwners visible,
        Expression<Func<T, bool>>? alsoVisible, CancellationToken cancellationToken)
        where T : Aggregate<Guid>, IHasOwner =>
        _context.Set<T>().VisibleTo(visible, x => x.OwnerId, alsoVisible)
            .FirstOrDefaultAsync(x => x.Id == id, cancellationToken)!;
}
