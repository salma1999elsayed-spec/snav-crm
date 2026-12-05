using Ardalis.GuardClauses;
using BuildingBlocks.Core.CQRS;
using BuildingBlocks.Core.Event;
using FluentValidation;
using CRM.Data;
namespace CRM.Contact.Features.CreatingContact.V1;
using BuildingBlocks.Web;
using CRM.Models;

public record CreateContact(
    string? Code, Guid? AccountId, string? Title,
    string? Salutation, string? FirstName, string? LastName,
    string? Email, string? Phone, string? PhoneExtension, string? Fax, string? Mobile, string? Position,
    string? ReportsTo, string? Description,
    string? MailingStreet, string? MailingCity, string? MailingState, string? MailingZip, string? MailingCountry,
    Guid? LeadSourceId, string? Owner = null,
    // Reports To: another contact of the same account. See ContactReportsTo.
    Guid? ReportsToId = null,
    // The whole name, for a client that sends one line (the old gateway's CreateContactRequest): used only when
    // FirstName and LastName are both empty, split as the server splits names (the last word is the last name).
    string? FullName = null
    ) : ICommand<ContactResult>, IInternalCommand
{
    public Guid Id { get; init; } = Guid.NewGuid();

    /// <summary>The first and last name to store: the ones given, else FullName split.</summary>
    public (string? First, string Last) Names => ContactNames.Resolve(FirstName, LastName, FullName);
}

/// <summary>How a contact's first and last name are read from a request that may send them apart or as one line.</summary>
public static class ContactNames
{
    public static (string? First, string Last) Resolve(string? firstName, string? lastName, string? fullName)
    {
        var first = string.IsNullOrWhiteSpace(firstName) ? null : firstName.Trim();
        var last = string.IsNullOrWhiteSpace(lastName) ? null : lastName.Trim();
        if (first is null && last is null && !string.IsNullOrWhiteSpace(fullName))
        {
            var parts = fullName.Trim().Split(' ', StringSplitOptions.RemoveEmptyEntries);
            last = parts[^1];
            first = parts.Length > 1 ? string.Join(' ', parts[..^1]) : null;
        }
        return (first, last ?? "");
    }
}

public record CreateContactResult(Guid Id,
   string? Code, Guid? AccountId, string? Title, string? FullName, string? Email, string? Phone, string? PhoneExtension, string? Fax, string? Mobile, string? Position
    );

public record ContactCreatedDomainEvent(Guid Id, string? Code, Guid? AccountId, string? Title, string? FullName, string? Email, string? Phone, string? PhoneExtension, string? Fax, string? Mobile, string? Position) : IDomainEvent;

public class CreateContactValidator : AbstractValidator<CreateContact>
{
    public CreateContactValidator()
    {
        RuleFor(x => x.Email).MaximumLength(255);
        RuleFor(x => x.AccountId).NotNull();
        // Only the last name is required: a lead with a last name alone converts.
        RuleFor(x => x.Names.First).MaximumLength(100).When(x => !string.IsNullOrEmpty(x.Names.First)).OverridePropertyName("FirstName");
        RuleFor(x => x.Names.Last).NotEmpty().WithMessage("'Last Name' must not be empty.").MaximumLength(100).OverridePropertyName("LastName");
        // Phone is optional: a contact reachable only by email is valid, and requiring it here
        // silently broke every Lead conversion whose lead had no phone — the account was created,
        // then the contact create 400'd on this rule, so the chain died with an orphaned account
        // (the "only accounts recorded, and duplicated on every retry" symptom seen on staging).
        RuleFor(x => x.Phone).MaximumLength(50).When(x => !string.IsNullOrEmpty(x.Phone));
        // Neither one is required alone, but a contact needs one of them to be reached.
        RuleFor(x => x).Must(x => ContactReachability.HasPhoneOrEmail(x.Phone, x.Email, x.Mobile))
            .OverridePropertyName("Phone").WithMessage(ContactReachability.Message);
    }
}

public class CreateContactHandler : ICommandHandler<CreateContact, ContactResult>
{
    private readonly ApplicationDbContext _context;
    private readonly ILogger<CreateContactHandler> _logger;
    private readonly IMapper _mapper;
    private readonly IContactValidations _validations;
    private readonly ICurrentTenantAndUserProvider _userProvider;
    private readonly ISettings _Settings;
    public CreateContactHandler(ApplicationDbContext context, ILogger<CreateContactHandler> logger, IMapper mapper, IContactValidations validations, ICurrentTenantAndUserProvider userProvider, ISettings settings)
    {
        _context = context;
        _logger = logger;
        _mapper = mapper;
        _validations = validations;
        _userProvider = userProvider;
        _Settings = settings;
    }

    public async Task<ContactResult> Handle(CreateContact request, CancellationToken cancellationToken)
    {
        _logger.LogInformation("CommandHandler {Command}, Request {Request}", nameof(CreateContact), request);
        Guard.Against.Null(request, nameof(request));

        var exist = await _context.Set<Contact>().FindAsync(request.Id, cancellationToken);
        if (exist is not null)
        {
            throw new Exceptions.ContactAlreadyExistsException();
        }

        await _validations.AddValidation(request, cancellationToken);

        var dataa = new Contact(request.Code, request.AccountId, request.Title,
            $"{request.Names.First} {request.Names.Last}".Trim(),
            request.Email, request.Phone, request.PhoneExtension, request.Fax, request.Mobile, request.Position)
        {
            Salutation = request.Salutation,
            FirstName = request.Names.First,
            LastName = request.Names.Last,
            ReportsTo = request.ReportsTo,
            Description = request.Description,
            MailingStreet = request.MailingStreet,
            MailingCity = request.MailingCity,
            MailingState = request.MailingState,
            MailingZip = request.MailingZip,
            MailingCountry = request.MailingCountry,
            LeadSourceId = request.LeadSourceId,
            Status = "Active",
        };

        // The owner given, else whoever creates the contact.
        dataa.Owner = string.IsNullOrWhiteSpace(request.Owner) ? _userProvider.GetCurrentUserId() : request.Owner.Trim();
        dataa.LastModified = DateTime.UtcNow;
        dataa.CreatedBy = _userProvider.GetCurrentUserId() ?? "0";
        dataa.LastModifiedBy = _userProvider.GetCurrentUserId() ?? "0";

        dataa.ReportsToId = await CRM.Contact.ContactReportsTo.ResolveAsync(_context, request.Id, request.AccountId,
            request.ReportsToId, false, null, cancellationToken);

        // No address given: the account's billing address, so the contact follows it from then on.
        await CRM.Account.AccountAddressSync.FillNewContactAsync(_context, dataa, cancellationToken);

        var entry = (await _context.AddAsync(dataa, cancellationToken));
        await _context.SaveChangesAsync(cancellationToken);
        var _event = _mapper.Map<ContactCreatedDomainEvent>(dataa);
        dataa.AddDomainEvent(_event);
        var created = _mapper.Map<ContactResult>(dataa);
        await CRM.Contact.ContactReportsTo.FillNamesAsync(_context, new[] { created }, cancellationToken);
        return created;
    }
}