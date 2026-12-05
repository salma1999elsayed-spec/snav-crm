using Ardalis.GuardClauses;
using BuildingBlocks.Core.CQRS;
using BuildingBlocks.Core.Event;
using CRM.Data;
using FluentValidation;
namespace CRM.ListView.Features.UpdatingListView.V1;
using CRM.Models;
using BuildingBlocks.Web;

/// <summary>
/// Changes one of the caller's views. Columns, SortField and SortDirection left out (null) keep what the view has, so a
/// client that does not know them never wipes them; an empty list / empty SortField puts the page's defaults back.
/// </summary>
public record UpdateListView(Guid Id, string Name, string Visibility, string? FiltersJson,
    IReadOnlyList<string>? Columns = null, string? SortField = null, string? SortDirection = null) : ICommand<ListViewResult>, IInternalCommand;
public record ListViewUpdatedDomainEvent(Guid Id, string Name, string EntityType, string Visibility, string? OwnerId, string? FiltersJson) : IDomainEvent;

public class UpdateListViewValidator : AbstractValidator<UpdateListView>
{
    public UpdateListViewValidator()
    {
        RuleFor(x => x.Id).NotEmpty();
        RuleFor(x => x.Name).NotEmpty().MaximumLength(100);
        RuleFor(x => x.Visibility).Must(v => v == "OnlyMe" || v == "AllUsers").WithMessage("Visibility must be 'OnlyMe' or 'AllUsers'.");
        ListViewLayout.AddRules(this, x => x.Columns, x => x.SortField, x => x.SortDirection);
    }
}

public class UpdateListViewHandler : ICommandHandler<UpdateListView, ListViewResult>
{
    private readonly ApplicationDbContext _context;
    private readonly ILogger<UpdateListViewHandler> _logger;
    private readonly IMapper _mapper;
    private readonly CRM.Shared.IRecordVisibility _visibility;
    public UpdateListViewHandler(ApplicationDbContext context, ILogger<UpdateListViewHandler> logger, IMapper mapper, CRM.Shared.IRecordVisibility visibility)
    {
        _context = context;
        _logger = logger;
        _mapper = mapper;
        _visibility = visibility;
    }

    public async System.Threading.Tasks.Task<ListViewResult> Handle(UpdateListView request, CancellationToken cancellationToken)
    {
        Guard.Against.Null(request, nameof(request));
        var exist = await _context.Set<CRM.Models.ListView>().FindAsync(request.Id, cancellationToken);
        if (exist is null)
            throw new BuildingBlocks.Exceptions.ServiceDomainException($"Not Found Record with id({request.Id}) !");
        if (!CRM.ListView.ListViewOwnership.CanChange(exist, await _visibility.GetAsync(cancellationToken)))
            throw new BuildingBlocks.Exceptions.CustomForbiddenException("Only the owner of a list view can change it.");

        var entry = exist with
        {
            Name = request.Name,
            Visibility = request.Visibility,
            FiltersJson = request.FiltersJson,
            ColumnsJson = request.Columns is null ? exist.ColumnsJson : ListViewLayout.WriteColumns(request.Columns),
            SortField = request.SortField is null ? exist.SortField : (request.SortField.Length == 0 ? null : request.SortField),
            SortDirection = request.SortField is null ? exist.SortDirection : (request.SortField.Length == 0 ? null : request.SortDirection),
        };
        _context.Entry(exist).CurrentValues.SetValues(entry);
        var _event = _mapper.Map<ListViewUpdatedDomainEvent>(entry);
        entry.AddDomainEvent(_event);
        return ListViewResult.From(entry);
    }
}