// CRM/Contact/Features/SettingContactActive/V1/SetContactActive.cs
using Ardalis.GuardClauses;
using BuildingBlocks.Core.CQRS;
using BuildingBlocks.Core.Event;
using BuildingBlocks.Web;
using CRM.Data;
using FluentValidation;
namespace CRM.Contact.Features.SettingContactActive.V1;
using CRM.Account.Features.SettingAccountActive.V1;
using CRM.Models;

public static class ContactStatuses
{
    public const string Active = "Active";
    public const string Inactive = "Inactive";
    public const string LeftCompany = "Left Company";
}

/// <summary>
/// Deactivates a contact, as Inactive or as Left Company, with the reason; or brings it back as
/// Active, which clears the reason.
/// </summary>
public record SetContactActive(Guid Id, bool Active, string? Reason, bool LeftCompany = false, string? Details = null) : ICommand<ContactResult>, IInternalCommand;

public class SetContactActiveValidator : AbstractValidator<SetContactActive>
{
    public SetContactActiveValidator()
    {
        RuleFor(x => x.Id).NotEmpty();
        RuleFor(x => x.Reason)
            .NotEmpty().When(x => !x.Active).WithMessage("Say why the contact is being deactivated.")
            .MaximumLength(DeactivationLimits.ReasonMaxLength);
    }
}

public class SetContactActiveHandler : ICommandHandler<SetContactActive, ContactResult>
{
    private readonly ApplicationDbContext _context;
    private readonly IMapper _mapper;
    private readonly ICurrentTenantAndUserProvider _userProvider;
    public SetContactActiveHandler(ApplicationDbContext context, IMapper mapper, ICurrentTenantAndUserProvider userProvider)
    {
        _context = context;
        _mapper = mapper;
        _userProvider = userProvider;
    }

    public async Task<ContactResult> Handle(SetContactActive request, CancellationToken cancellationToken)
    {
        Guard.Against.Null(request, nameof(request));
        var contact = await _context.Set<Contact>().FindAsync(new object[] { request.Id }, cancellationToken)
            ?? throw new BuildingBlocks.Exceptions.NotFoundException("RECORD NOT FOUND " + request.Id);

        // The same rules and Record History as a status changed through UpdateContact.
        var status = request.Active ? ContactStatuses.Active
            : request.LeftCompany ? ContactStatuses.LeftCompany : ContactStatuses.Inactive;
        CRM.Contact.ContactStatusChange.Apply(_context, contact, status, request.Reason, request.Details, _userProvider.GetCurrentUserId());
        await _context.SaveChangesAsync(cancellationToken);
        return _mapper.Map<ContactResult>(contact);
    }
}
