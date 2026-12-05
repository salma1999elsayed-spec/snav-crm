using Ardalis.GuardClauses;
using BuildingBlocks.Core.CQRS;
using BuildingBlocks.Core.Event;
using FluentValidation;
using CRM.Data;
namespace CRM.ListView.Features.CreatingListView.V1;
using CRM.Models;
using BuildingBlocks.Web;
/// <summary>
/// A new list view of the caller's. Columns (the visible column keys, in order) and SortField/SortDirection are
/// optional: without them the page shows its default columns and order.
/// </summary>
public record CreateListView(string Name, string EntityType, string Visibility, string? FiltersJson,
    IReadOnlyList<string>? Columns = null, string? SortField = null, string? SortDirection = null) : ICommand<ListViewResult>, IInternalCommand
{
    public Guid Id { get; init; } = Guid.NewGuid();
}

public record ListViewCreatedDomainEvent(Guid Id, string Name, string EntityType, string Visibility, string? OwnerId, string? FiltersJson) : IDomainEvent;

public class CreateListViewValidator : AbstractValidator<CreateListView>
{
    public CreateListViewValidator()
    {
        RuleFor(x => x.Name).NotEmpty().MaximumLength(100);
        RuleFor(x => x.EntityType).NotEmpty().MaximumLength(50);
        RuleFor(x => x.Visibility).Must(v => v == "OnlyMe" || v == "AllUsers").WithMessage("Visibility must be 'OnlyMe' or 'AllUsers'.");
        ListViewLayout.AddRules(this, x => x.Columns, x => x.SortField, x => x.SortDirection);
    }
}

public class CreateListViewHandler : ICommandHandler<CreateListView, ListViewResult>
{
    private readonly ApplicationDbContext _context;
    private readonly ILogger<CreateListViewHandler> _logger;
    private readonly IMapper _mapper;
    private readonly CRM.Shared.IRecordVisibility _visibility;
    public CreateListViewHandler(ApplicationDbContext context, ILogger<CreateListViewHandler> logger, IMapper mapper, CRM.Shared.IRecordVisibility visibility)
    {
        _context = context;
        _logger = logger;
        _mapper = mapper;
        _visibility = visibility;
    }

    public async System.Threading.Tasks.Task<ListViewResult> Handle(CreateListView request, CancellationToken cancellationToken)
    {
        _logger.LogInformation("CommandHandler {Command}, Request {Request}", nameof(CreateListView), request);
        Guard.Against.Null(request, nameof(request));

        // A view always belongs to a real user (no "0" owner any more).
        var ownerId = (await _visibility.GetAsync(cancellationToken)).UserId
                      ?? throw new BuildingBlocks.Exceptions.UnauthorizedException("A signed-in user is required to create a list view.");
        var newEntity = new CRM.Models.ListView(request.Name, request.EntityType, request.Visibility, ownerId, request.FiltersJson)
        {
            Id = request.Id,
            ColumnsJson = ListViewLayout.WriteColumns(request.Columns),
            SortField = string.IsNullOrEmpty(request.SortField) ? null : request.SortField,
            SortDirection = string.IsNullOrEmpty(request.SortField) ? null : request.SortDirection,
        };
        var entry = (await _context.AddAsync(newEntity, cancellationToken)).Entity;
        var _event = _mapper.Map<ListViewCreatedDomainEvent>(entry);
        entry.AddDomainEvent(_event);

        return ListViewResult.From(entry);
    }
}