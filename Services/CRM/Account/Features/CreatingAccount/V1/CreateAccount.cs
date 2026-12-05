using Ardalis.GuardClauses;
using BuildingBlocks.Core.CQRS;
using BuildingBlocks.Core.Event;
using FluentValidation;
using CRM.Data;
namespace CRM.Account.Features.CreatingAccount.V1;
using BuildingBlocks.Web;
using CRM.Models;

public record CreateAccount(
    string? Code, string? Name, string? Description, string? ArabicDescription, string? Email, string? Phone, string? Fax, string? Url, string? Address, string? CityId, string? Note,
    Guid? AccountTypeId, Guid? SectorId, int? TotalEmployees, decimal? AnnualRevenue, string? OwnerName,
    string? BoardChairmanName, string? HrdirectorName, string? SalesDirectorName, string? ChiefExecutiveOfficerName,
    string? TrainingDirectorName, string? ServiceSupportDirectorName, string? FinancialDirectorName, string? ItdirectorName,
    string? OperationsDirectorName, string? Environment, string? LocationOnMap,
    Guid? ParentAccountId, Guid? AccountClassificationId, Guid? AccountLifecycleStatusId, Guid? IndustryId,
    string? BillingStreet, string? BillingCity, string? BillingState, string? BillingZip, string? BillingCountry,
    string? ShippingStreet, string? ShippingCity, string? ShippingState, string? ShippingZip, string? ShippingCountry,
    Guid? PrimaryContactId = null,
    // The user confirmed this is a different company from the accounts like it (AccountDuplicates).
    bool AllowDuplicate = false,
    // The Code of one of the workspace's CRM currencies; blank for none.
    string? CurrencyCode = null
    ) : ICommand<AccountResult>, IInternalCommand
{
    public Guid Id { get; init; } = Guid.NewGuid();
}

public record AccountCreatedDomainEvent : AccountResult, IDomainEvent;

public class CreateAccountValidator : AbstractValidator<CreateAccount>
{
    public CreateAccountValidator()
    {
        // Code is optional (it is `string?` on the entity and UpdateAccount only caps its
        // length). Validate the 3–10 length only when a Code is actually supplied, so
        // Lead→Account conversion — which sends no Code — is not rejected with a 400.
        RuleFor(x => x.Code).MinimumLength(3).MaximumLength(10).When(x => !string.IsNullOrEmpty(x.Code));
        RuleFor(x => x.Name).NotEmpty().MaximumLength(100);
        // Phone is optional: an account is valid with only a name/email, and requiring it here
        // rejected Lead→Account conversion for any lead with no phone. Kept consistent with
        // CreateContactValidator, which relaxes the same rule for the same reason.
        RuleFor(x => x.Phone).MaximumLength(50).When(x => !string.IsNullOrEmpty(x.Phone));
    }
}

public class CreateAccountHandler : ICommandHandler<CreateAccount, AccountResult>
{
    private readonly ApplicationDbContext _context;
    private readonly ILogger<CreateAccountHandler> _logger;
    private readonly IMapper _mapper;
    private readonly IAccountValidations _validations;
    private readonly ICurrentTenantAndUserProvider _userProvider;
    private readonly ISettings _Settings;
    public CreateAccountHandler(ApplicationDbContext context, ILogger<CreateAccountHandler> logger, IMapper mapper, IAccountValidations validations, ICurrentTenantAndUserProvider userProvider, ISettings settings)
    {
        _context = context;
        _logger = logger;
        _mapper = mapper;
        _validations = validations;
        _userProvider = userProvider;
        _Settings = settings;
    }

    public async Task<AccountResult> Handle(CreateAccount request, CancellationToken cancellationToken)
    {
        _logger.LogInformation("CommandHandler {Command}, Request {Request}", nameof(CreateAccount), request);
        Guard.Against.Null(request, nameof(request));

        var exist = await _context.Set<Account>().FindAsync(request.Id, cancellationToken);
        if (exist is not null)
        {
            throw new Exceptions.AccountAlreadyExistsException();
        }

        await _validations.AddValidation(request, cancellationToken);

        // The owner picked on the form, else whoever creates the account (default).
        var ownerId = string.IsNullOrWhiteSpace(request.OwnerName) ? _userProvider.GetCurrentUserId() : request.OwnerName.Trim();
        var dataa = new Account(request.Code, request.Description, request.ArabicDescription, request.Email, request.Phone, request.Fax, request.Url, request.Address, request.Note, request.TotalEmployees, request.AnnualRevenue, ownerId, request.BoardChairmanName, request.HrdirectorName, request.SalesDirectorName, request.ChiefExecutiveOfficerName, request.TrainingDirectorName, request.ServiceSupportDirectorName, request.FinancialDirectorName, request.ItdirectorName, request.OperationsDirectorName, request.Environment, request.LocationOnMap, request.CityId, request.AccountTypeId, request.SectorId)
        {
            Name = request.Name,
            ParentAccountId = request.ParentAccountId,
            AccountClassificationId = request.AccountClassificationId,
            AccountLifecycleStatusId = request.AccountLifecycleStatusId,
            IndustryId = request.IndustryId,
            BillingStreet = request.BillingStreet,
            BillingCity = request.BillingCity,
            BillingState = request.BillingState,
            BillingZip = request.BillingZip,
            BillingCountry = request.BillingCountry,
            ShippingStreet = request.ShippingStreet,
            ShippingCity = request.ShippingCity,
            ShippingState = request.ShippingState,
            ShippingZip = request.ShippingZip,
            ShippingCountry = request.ShippingCountry,
            PrimaryContactId = request.PrimaryContactId,
            CurrencyCode = await CRM.Accounts.AccountCurrency.ResolveAsync(_context, request.CurrencyCode, cancellationToken),
        };

        dataa.LastModified = DateTime.UtcNow;
        dataa.CreatedBy = _userProvider.GetCurrentUserId() ?? "0";
        dataa.LastModifiedBy = _userProvider.GetCurrentUserId() ?? "0";

        var entry = (await _context.AddAsync(dataa, cancellationToken));
        await _context.SaveChangesAsync(cancellationToken);
        var _event = _mapper.Map<AccountCreatedDomainEvent>(dataa);
        dataa.AddDomainEvent(_event);
        return _mapper.Map<AccountResult>(dataa);
    }
}