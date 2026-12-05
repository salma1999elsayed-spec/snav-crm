// CRM/Quote/Features/CreatingQuote/V1/CreateQuote.cs
using Ardalis.GuardClauses;
using BuildingBlocks.Core.CQRS;
using BuildingBlocks.Core.Event;
using FluentValidation;
using CRM.Data;
using Microsoft.EntityFrameworkCore;
namespace CRM.Quote.Features.CreatingQuote.V1;
using CRM.Models;

public record CreateQuote(string Name, Guid OpportunityId, string Status, DateTime? ExpirationDate, string? Description,
    string? WarehouseErpId = null, string? WarehouseCode = null) : ICommand<QuoteResult>, IInternalCommand
{
    public Guid Id { get; init; } = Guid.NewGuid();
}
public record QuoteCreatedDomainEvent(Guid Id, string Name, Guid OpportunityId, string Status, bool IsSynced, DateTime? ExpirationDate, string? Description) : IDomainEvent;

public class CreateQuoteValidator : AbstractValidator<CreateQuote>
{
    public CreateQuoteValidator()
    {
        RuleFor(x => x.Name).NotEmpty().MaximumLength(150);
        RuleFor(x => x.OpportunityId).NotEmpty();
        RuleFor(x => x.Status).NotEmpty().Must(s => CRM.Quote.Features.UpdatingQuote.V1.QuoteStatuses.All.Contains(s))
            .WithMessage("Status must be one of: " + string.Join(", ", CRM.Quote.Features.UpdatingQuote.V1.QuoteStatuses.All));
    }
}

public class CreateQuoteHandler : ICommandHandler<CreateQuote, QuoteResult>
{
    private readonly ApplicationDbContext _context;
    private readonly ILogger<CreateQuoteHandler> _logger;
    private readonly IMapper _mapper;
    public CreateQuoteHandler(ApplicationDbContext context, ILogger<CreateQuoteHandler> logger, IMapper mapper)
    {
        _context = context;
        _logger = logger;
        _mapper = mapper;
    }

    public async System.Threading.Tasks.Task<QuoteResult> Handle(CreateQuote request, CancellationToken cancellationToken)
    {
        _logger.LogInformation("CommandHandler {Command}, Request {Request}", nameof(CreateQuote), request);
        Guard.Against.Null(request, nameof(request));

        var opportunity = await _context.Set<Opportunity>().AsNoTracking()
            .Where(x => x.Id == request.OpportunityId).Select(x => new { x.AccountId }).FirstOrDefaultAsync(cancellationToken);
        if (opportunity is null)
            throw new BuildingBlocks.Exceptions.ConflictException($"There is NO Opportunity with this Id ({request.OpportunityId})");
        // A competitor takes no quotes (the Type of the opportunity's account).
        await CRM.AccountType.AccountTypeRules.EnsureAllowsAsync(_context, opportunity.AccountId, CRM.AccountType.AccountRecordKind.Quote, cancellationToken);

        var newEntity = new CRM.Models.Quote(request.Name, request.OpportunityId, request.Status, false, request.ExpirationDate, request.Description)
        {
            Id = request.Id,
            WarehouseErpId = EmptyToNull(request.WarehouseErpId),
            WarehouseCode = EmptyToNull(request.WarehouseCode),
        };
        var entry = (await _context.AddAsync(newEntity, cancellationToken)).Entity;
        var _event = _mapper.Map<QuoteCreatedDomainEvent>(entry);
        entry.AddDomainEvent(_event);

        return _mapper.Map<QuoteResult>(entry);
    }

    private static string? EmptyToNull(string? value) => string.IsNullOrWhiteSpace(value) ? null : value.Trim();
}