using Ardalis.GuardClauses;
using Microsoft.EntityFrameworkCore;
using BuildingBlocks.Core.CQRS;
using BuildingBlocks.Core.Event;
using FluentValidation;
using CRM.Data;
namespace CRM.Account.Features.UpdatingAccount.V1;
using CRM.Models;
using CRM.Accounts;
using BuildingBlocks.Web;

public record UpdateAccount(Guid Id,
    string? Code, string? Name, string? Description, string? ArabicDescription, string? Email, string? Phone, string? Fax, string? Url, string? Address, string? CityId, string? Note,
    Guid? AccountTypeId, Guid? SectorId, int? TotalEmployees, decimal? AnnualRevenue, string? OwnerName,
    string? BoardChairmanName, string? HrdirectorName, string? SalesDirectorName, string? ChiefExecutiveOfficerName,
    string? TrainingDirectorName, string? ServiceSupportDirectorName, string? FinancialDirectorName, string? ItdirectorName,
    string? OperationsDirectorName, string? Environment, string? LocationOnMap,
    Guid? ParentAccountId, Guid? AccountClassificationId, Guid? AccountLifecycleStatusId, Guid? IndustryId,
    string? BillingStreet, string? BillingCity, string? BillingState, string? BillingZip, string? BillingCountry,
    string? ShippingStreet, string? ShippingCity, string? ShippingState, string? ShippingZip, string? ShippingCountry,
    Guid? PrimaryContactId = null,
    // Active / Inactive ("" keeps the stored state), and the address parts to empty.
    string? Status = null, string? StatusReason = null,
    IReadOnlyCollection<string>? ClearedFields = null,
    // The Code of one of the workspace's CRM currencies; blank keeps the stored one (ClearedFields empties it).
    string? CurrencyCode = null
  ) : ICommand<AccountResult>, IInternalCommand;

public record AccountUpdatedDomainEvent : AccountResult, IDomainEvent;

public class UpdateAccountValidator : AbstractValidator<UpdateAccount>
{
    public UpdateAccountValidator()
    {
        // Its code as it was saved: ERP sync writes the ERP's code, which may be longer than
        // the 10 a code typed on create may have, and every edit sends it back.
        RuleFor(x => x.Code).MaximumLength(50);
        RuleFor(x => x.Name).NotEmpty();
        RuleFor(x => x.Status)
            .Must(s => string.IsNullOrWhiteSpace(s) || s.Trim().Equals(AccountStatuses.Active, StringComparison.OrdinalIgnoreCase)
                || s.Trim().Equals(AccountStatuses.Inactive, StringComparison.OrdinalIgnoreCase))
            .WithMessage("Status is Active or Inactive.");
        RuleFor(x => x.StatusReason)
            .NotEmpty().When(x => string.Equals(x.Status?.Trim(), AccountStatuses.Inactive, StringComparison.OrdinalIgnoreCase))
            .WithMessage("Say why the account is being deactivated.")
            .MaximumLength(CRM.Account.Features.SettingAccountActive.V1.DeactivationLimits.ReasonMaxLength);
    }
}

public class UpdateAccountHandler : ICommandHandler<UpdateAccount, AccountResult>
{
    private readonly ApplicationDbContext _context;
    private readonly ILogger<UpdateAccountHandler> _logger;
    private readonly IMapper _mapper;
    private readonly IAccountValidations _validations;
    private readonly ICurrentTenantAndUserProvider _userProvider;
    public UpdateAccountHandler(ApplicationDbContext context, ILogger<UpdateAccountHandler> logger, IMapper mapper, IAccountValidations validations, ICurrentTenantAndUserProvider userProvider)
    {
        _context = context;
        _logger = logger;
        _mapper = mapper;
        _validations = validations;
        _userProvider = userProvider;
    }

    public async Task<AccountResult> Handle(UpdateAccount request, CancellationToken cancellationToken)
    {
        _logger.LogInformation("CommandHandler {Command}, Request {Request}", nameof(UpdateAccount), request);
        Guard.Against.Null(request, nameof(request));

        var exist = await _context.Set<Account>().FindAsync(request.Id, cancellationToken);
        if (exist is null)
        {
            throw new BuildingBlocks.Exceptions.ServiceDomainException($"Not Found Record with id({request.Id}) !");
        }

        await _validations.UpdateValidation(_mapper.Map<UpdateAccount>(request), cancellationToken);

        var cleared = new HashSet<string>(request.ClearedFields ?? Array.Empty<string>(), StringComparer.OrdinalIgnoreCase);
        // A value replaces the stored address part; a blank keeps it, unless it was asked to be emptied.
        string? Keep(string? incoming, string? stored, [System.Runtime.CompilerServices.CallerArgumentExpression(nameof(incoming))] string field = "")
        {
            if (!string.IsNullOrWhiteSpace(incoming)) { return incoming; }
            var name = field[(field.LastIndexOf('.') + 1)..];
            return AccountClearableFields.Names.Contains(name) && cleared.Contains(name) ? null : stored;
        }

        var entry = exist with
        {
            Id = request.Id,
            Name = request.Name,
            AccountTypeId = request.AccountTypeId,
            Address = request.Address,
            AnnualRevenue = request.AnnualRevenue,
            BoardChairmanName = request.BoardChairmanName,
            ChiefExecutiveOfficerName = request.ChiefExecutiveOfficerName,
            CityId = request.CityId,
            Email = request.Email,
            Environment = request.Environment,
            Url = request.Url,
            TrainingDirectorName = request.TrainingDirectorName,
            TotalEmployees = request.TotalEmployees,
            ServiceSupportDirectorName = request.ServiceSupportDirectorName,
            SectorId = request.SectorId,
            SalesDirectorName = request.SalesDirectorName,
            OwnerName = request.OwnerName,
            Phone = request.Phone,
            OperationsDirectorName = request.OperationsDirectorName,
            Note = request.Note,
            Fax = request.Fax,
            LocationOnMap = request.LocationOnMap,
            ItdirectorName = request.ItdirectorName,
            HrdirectorName = request.HrdirectorName,
            FinancialDirectorName = request.FinancialDirectorName,
            ArabicDescription = request.ArabicDescription,
            Code = request.Code,
            Description = request.Description,

            ParentAccountId = request.ParentAccountId,
            AccountClassificationId = request.AccountClassificationId,
            AccountLifecycleStatusId = request.AccountLifecycleStatusId,
            IndustryId = request.IndustryId,
            // Not sent (blank) keeps the stored address: every edit used to wipe the billing address a
            // lead conversion filled in, since the gRPC server had no address to pass. ClearedFields
            // empties a part the user blanked.
            BillingStreet = Keep(request.BillingStreet, exist.BillingStreet),
            BillingCity = Keep(request.BillingCity, exist.BillingCity),
            BillingState = Keep(request.BillingState, exist.BillingState),
            BillingZip = Keep(request.BillingZip, exist.BillingZip),
            BillingCountry = Keep(request.BillingCountry, exist.BillingCountry),
            ShippingStreet = Keep(request.ShippingStreet, exist.ShippingStreet),
            ShippingCity = Keep(request.ShippingCity, exist.ShippingCity),
            ShippingState = Keep(request.ShippingState, exist.ShippingState),
            ShippingZip = Keep(request.ShippingZip, exist.ShippingZip),
            ShippingCountry = Keep(request.ShippingCountry, exist.ShippingCountry),
            PrimaryContactId = request.PrimaryContactId ?? exist.PrimaryContactId,
            CurrencyCode = string.IsNullOrWhiteSpace(request.CurrencyCode)
                ? Keep(request.CurrencyCode, exist.CurrencyCode)
                : await CRM.Accounts.AccountCurrency.ResolveAsync(_context, request.CurrencyCode, cancellationToken),

            LastModified = DateTime.UtcNow,
            LastModifiedBy = _userProvider.GetCurrentUserId() ?? "",
        };
        var user = _userProvider.GetCurrentUserId();
        await CRM.RecordHistory.OwnerChange.ApplyAsync(_context, CRM.RecordHistory.HistoryEntities.Account, exist.Id,
            exist.OwnerName, request.OwnerName, user, cancellationToken);
        // Every changed field goes to Account History, with its old and new value.
        await AccountChanges.TrackAsync(_context, exist, entry, user, cancellationToken);
        // A new billing address reaches the contacts that still have the old one, or none (AccountAddressSync).
        await CRM.Account.AccountAddressSync.ApplyAsync(_context, exist, entry, user, cancellationToken);
        _context.Entry(exist).CurrentValues.SetValues(entry);
        AccountChanges.ApplyStatus(_context, exist, request.Status, request.StatusReason, user);

        var _event = _mapper.Map<AccountUpdatedDomainEvent>(entry);
        entry.AddDomainEvent(_event);
        // The tracked row: it carries the Active / Inactive state ApplyStatus set.
        return _mapper.Map<AccountResult>(exist);
    }
}