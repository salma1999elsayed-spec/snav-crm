// CRM/Account/Features/SettingAccountActive/V1/SetAccountActive.cs
using Ardalis.GuardClauses;
using BuildingBlocks.Core.CQRS;
using BuildingBlocks.Core.Event;
using BuildingBlocks.Web;
using CRM.Data;
using FluentValidation;
namespace CRM.Account.Features.SettingAccountActive.V1;
using CRM.Models;

/// <summary>
/// Deactivates an account, with the reason, or brings it back. A deactivated account keeps its
/// records; it is just no longer worked. Reactivating clears the reason.
/// </summary>
public record SetAccountActive(Guid Id, bool Active, string? Reason) : ICommand<AccountResult>, IInternalCommand;

public static class DeactivationLimits
{
    public const int ReasonMaxLength = 250;
}

public class SetAccountActiveValidator : AbstractValidator<SetAccountActive>
{
    public SetAccountActiveValidator()
    {
        RuleFor(x => x.Id).NotEmpty();
        RuleFor(x => x.Reason)
            .NotEmpty().When(x => !x.Active).WithMessage("Say why the account is being deactivated.")
            .MaximumLength(DeactivationLimits.ReasonMaxLength);
    }
}

public class SetAccountActiveHandler : ICommandHandler<SetAccountActive, AccountResult>
{
    private readonly ApplicationDbContext _context;
    private readonly IMapper _mapper;
    private readonly ICurrentTenantAndUserProvider _userProvider;
    public SetAccountActiveHandler(ApplicationDbContext context, IMapper mapper, ICurrentTenantAndUserProvider userProvider)
    {
        _context = context;
        _mapper = mapper;
        _userProvider = userProvider;
    }

    public async Task<AccountResult> Handle(SetAccountActive request, CancellationToken cancellationToken)
    {
        Guard.Against.Null(request, nameof(request));
        var account = await _context.Set<Account>().FindAsync(new object[] { request.Id }, cancellationToken)
            ?? throw new BuildingBlocks.Exceptions.NotFoundException("RECORD NOT FOUND " + request.Id);

        var user = _userProvider.GetCurrentUserId() ?? "";
        CRM.RecordHistory.RecordHistoryLog.Track(_context, CRM.RecordHistory.HistoryEntities.Account, account.Id,
            CRM.RecordHistory.HistoryFields.Active, account.IsActive ? "Active" : "Inactive",
            request.Active ? "Active" : $"Inactive: {request.Reason?.Trim()}", user);
        account.IsActive = request.Active;
        account.DeactivationReason = request.Active ? null : request.Reason!.Trim();
        account.DeactivatedAt = request.Active ? null : DateTime.UtcNow;
        account.DeactivatedBy = request.Active ? null : user;
        account.LastModified = DateTime.UtcNow;
        account.LastModifiedBy = user;
        await _context.SaveChangesAsync(cancellationToken);
        return _mapper.Map<AccountResult>(account);
    }
}
