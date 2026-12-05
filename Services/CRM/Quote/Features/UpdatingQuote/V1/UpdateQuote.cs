// CRM/Quote/Features/UpdatingQuote/V1/UpdateQuote.cs
using Ardalis.GuardClauses;
using BuildingBlocks.Core.CQRS;
using BuildingBlocks.Core.Event;
using CRM.Data;
using FluentValidation;
namespace CRM.Quote.Features.UpdatingQuote.V1;
using CRM.Models;

// The warehouse: null keeps the stored one (callers that do not send it), an empty string removes it.
public record UpdateQuote(Guid Id, string Name, string Status, DateTime? ExpirationDate, string? Description,
    string? WarehouseErpId = null, string? WarehouseCode = null) : ICommand<QuoteResult>, IInternalCommand;
public record QuoteUpdatedDomainEvent(Guid Id, string Name, Guid? OpportunityId, string Status, bool IsSynced, DateTime? ExpirationDate, string? Description) : IDomainEvent;

public static class QuoteStatuses
{
    // Kept in step with QUOTE_STATUSES in the CRM frontend (quotes/quote.models.ts).
    public static readonly string[] All = { "Draft", "In Review", "Approved", "Presented", "Accepted", "Rejected" };
}

public class UpdateQuoteValidator : AbstractValidator<UpdateQuote>
{
    public UpdateQuoteValidator()
    {
        RuleFor(x => x.Id).NotEmpty();
        RuleFor(x => x.Name).NotEmpty().MaximumLength(150);
        RuleFor(x => x.Status).NotEmpty().Must(s => QuoteStatuses.All.Contains(s))
            .WithMessage("Status must be one of: " + string.Join(", ", QuoteStatuses.All));
    }
}

public class UpdateQuoteHandler : ICommandHandler<UpdateQuote, QuoteResult>
{
    private readonly ApplicationDbContext _context;
    private readonly ILogger<UpdateQuoteHandler> _logger;
    private readonly IMapper _mapper;
    public UpdateQuoteHandler(ApplicationDbContext context, ILogger<UpdateQuoteHandler> logger, IMapper mapper)
    {
        _context = context;
        _logger = logger;
        _mapper = mapper;
    }

    public async System.Threading.Tasks.Task<QuoteResult> Handle(UpdateQuote request, CancellationToken cancellationToken)
    {
        _logger.LogInformation("CommandHandler {Command}, Request {Request}", nameof(UpdateQuote), request);
        Guard.Against.Null(request, nameof(request));
        var exist = await _context.Set<CRM.Models.Quote>().FindAsync(request.Id, cancellationToken);
        if (exist is null)
            throw new BuildingBlocks.Exceptions.NotFoundException("RECORD NOT FOUND " + request.Id);
        if (exist.FromErp)
            throw new BuildingBlocks.Exceptions.ConflictException(ErpQuotes.ReadOnlyMessage(exist.ErpNo));

        var entry = exist with
        {
            Name = request.Name,
            Status = request.Status,
            ExpirationDate = request.ExpirationDate,
            Description = request.Description,
            WarehouseErpId = request.WarehouseErpId is null ? exist.WarehouseErpId : EmptyToNull(request.WarehouseErpId),
            WarehouseCode = request.WarehouseCode is null ? exist.WarehouseCode : EmptyToNull(request.WarehouseCode),
        };
        _context.Entry(exist).CurrentValues.SetValues(entry);
        var _event = _mapper.Map<QuoteUpdatedDomainEvent>(entry);
        entry.AddDomainEvent(_event);
        return _mapper.Map<QuoteResult>(entry);
    }

    private static string? EmptyToNull(string? value) => string.IsNullOrWhiteSpace(value) ? null : value.Trim();
}
