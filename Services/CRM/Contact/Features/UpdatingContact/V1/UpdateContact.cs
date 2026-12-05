using Ardalis.GuardClauses;
using BuildingBlocks.Core.CQRS;
using BuildingBlocks.Core.Event;
using FluentValidation;
using CRM.Data;
namespace CRM.Contact.Features.UpdatingContact.V1;
using CRM.Models;
using CRM.Contacts;
using BuildingBlocks.Web;
using Microsoft.IdentityModel.Tokens;
using Microsoft.EntityFrameworkCore;

public record UpdateContact(Guid Id,
string? Code, Guid? AccountId, string? Title, string? FullName, string? Email, string? Phone, string? PhoneExtension, string? Fax, string? Mobile, string? Position,
    string? MailingStreet = null, string? MailingCity = null, string? MailingState = null, string? MailingZip = null, string? MailingCountry = null,
    string? Owner = null,
    // Active / Inactive / Left Company; blank keeps the status. See ContactStatusChange.
    string? Status = null, string? StatusReason = null, string? StatusDetails = null,
    // Reports To: null keeps the stored one, ClearReportsTo removes it. See ContactReportsTo.
    Guid? ReportsToId = null, bool ClearReportsTo = false
    ) : ICommand<UpdateContactResult>, IInternalCommand;

public record UpdateContactResult(Guid Id, string? Code, Guid? AccountId, string? Title, string? FullName, string? Email, string? Phone, string? PhoneExtension, string? Fax, string? Mobile, string? Position, Accountresponse? Account, string? Owner = null,
    string? Status = null, string? DeactivationReason = null, DateTime? DeactivatedAt = null, string? DeactivatedBy = null, string? StatusDetails = null,
    DateTime? LastModified = null, string? LastModifiedBy = null,
    Guid? ReportsToId = null, string? ReportsToName = null);


public record ContactUpdatedDomainEvent(Guid Id, string? Code, Guid? AccountId, string? Title, string? FullName, string? Email, string? Phone, string? PhoneExtension, string? Fax, string? Mobile, string? Position) : IDomainEvent;
    
public class UpdateContactValidator : AbstractValidator<UpdateContact>
{
    public UpdateContactValidator()
    {
        // Its code as it was saved: ERP sync writes the ERP's code, which may be longer than
        // the 10 a code typed on create may have, and every edit sends it back.
        RuleFor(x => x.Code).MaximumLength(50);
        RuleFor(x => x.AccountId).NotEmpty();
    }
}

public class UpdateContactHandler : ICommandHandler<UpdateContact, UpdateContactResult>
{
    private readonly ApplicationDbContext _context;
    private readonly ILogger<UpdateContactHandler> _logger;
    private readonly IMapper _mapper;
    private readonly IContactValidations _validations;

    private readonly ICurrentTenantAndUserProvider _userProvider;

    public UpdateContactHandler(ApplicationDbContext context, ILogger<UpdateContactHandler> logger, IMapper mapper, IContactValidations validations, ICurrentTenantAndUserProvider userProvider)
    {
        _context = context;
        _logger = logger;
        _mapper = mapper;
        _validations = validations;
        _userProvider = userProvider;
    }

    public async Task<UpdateContactResult> Handle(UpdateContact request, CancellationToken cancellationToken)
    {
        _logger.LogInformation("CommandHandler {Command}, Request {Request}", nameof(UpdateContact), request);
        Guard.Against.Null(request, nameof(request));
        var exist = await _context.Set<Contact>().FindAsync(request.Id, cancellationToken);
        if (exist is null)
        {
            throw new BuildingBlocks.Exceptions.ServiceDomainException($"Not Found Record with id({request.Id}) !");
        }

        await _validations.UpdateValidation(_mapper.Map<UpdateContact>(request), cancellationToken);



        exist.Code = !string.IsNullOrEmpty(request.Code) ? request.Code : exist.Code;
        exist.AccountId = request.AccountId;
        exist.Title = !string.IsNullOrEmpty(request.Title) ? request.Title : exist.Title;
        exist.FullName = !string.IsNullOrEmpty(request.FullName) ? request.FullName : exist.FullName;
        exist.Email = !string.IsNullOrEmpty(request.Email) ? request.Email : exist.Email;
        exist.Phone = !string.IsNullOrEmpty(request.Phone) ? request.Phone : exist.Phone;
        exist.PhoneExtension = !string.IsNullOrEmpty(request.PhoneExtension) ? request.PhoneExtension : exist.PhoneExtension;
        exist.Fax = !string.IsNullOrEmpty(request.Fax) ? request.Fax : exist.Fax;
        exist.Mobile = !string.IsNullOrEmpty(request.Mobile) ? request.Mobile : exist.Mobile;
        exist.Position = !string.IsNullOrEmpty(request.Position) ? request.Position : exist.Position;
        // A blank phone or email keeps the stored one, so the contact is checked as it will be saved.
        if (!ContactReachability.HasPhoneOrEmail(exist.Phone, exist.Email, exist.Mobile))
            throw new BuildingBlocks.Exceptions.ValidationException(ContactReachability.Message);
        exist.MailingStreet = !string.IsNullOrEmpty(request.MailingStreet) ? request.MailingStreet : exist.MailingStreet;
        exist.MailingCity = !string.IsNullOrEmpty(request.MailingCity) ? request.MailingCity : exist.MailingCity;
        exist.MailingState = !string.IsNullOrEmpty(request.MailingState) ? request.MailingState : exist.MailingState;
        exist.MailingZip = !string.IsNullOrEmpty(request.MailingZip) ? request.MailingZip : exist.MailingZip;
        exist.MailingCountry = !string.IsNullOrEmpty(request.MailingCountry) ? request.MailingCountry : exist.MailingCountry;

        // A blank owner keeps the current one, like the fields above. A new one takes the
        // contact's open tasks and calls with it, and the change is recorded.
        var user = _userProvider.GetCurrentUserId();
        if (CRM.RecordHistory.OwnerChange.IsChange(exist.Owner, request.Owner))
        {
            await CRM.RecordHistory.OwnerChange.ApplyAsync(_context, CRM.RecordHistory.HistoryEntities.Contact, exist.Id,
                exist.Owner, request.Owner, user, cancellationToken);
            exist.Owner = request.Owner!.Trim();
        }
        // Inactive / Left Company need a reason; Active brings the contact back with all it had.
        if (CRM.Contact.ContactStatusChange.Parse(request.Status) is { } status)
        {
            CRM.Contact.ContactStatusChange.Apply(_context, exist, status, request.StatusReason, request.StatusDetails, user);
        }
        // Reports To: another contact of the same account, never one of its own reports.
        exist.ReportsToId = await CRM.Contact.ContactReportsTo.ResolveAsync(_context, exist.Id, exist.AccountId,
            request.ReportsToId, request.ClearReportsTo, exist.ReportsToId, cancellationToken);
        exist.LastModified = DateTime.UtcNow;
        exist.LastModifiedBy = user ?? exist.LastModifiedBy;

        _context.Entry(exist).State = EntityState.Modified;

        var _event = _mapper.Map<ContactUpdatedDomainEvent>(exist);
        exist.AddDomainEvent(_event);

        var result = _mapper.Map<UpdateContactResult>(exist);
        var managerName = exist.ReportsToId is { } managerId
            ? await _context.Set<Contact>().AsNoTracking().Where(x => x.Id == managerId)
                .Select(x => x.FullName ?? ((x.FirstName ?? "") + " " + (x.LastName ?? "")).Trim()).FirstOrDefaultAsync(cancellationToken)
            : null;
        return result with { ReportsToId = exist.ReportsToId, ReportsToName = managerName };
    }
}
