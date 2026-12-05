using BuildingBlocks.Core.CQRS;
using CRM.Data;
using FluentValidation;
using Microsoft.AspNetCore.Mvc;
using Microsoft.EntityFrameworkCore;
using BuildingBlocks.Web;

namespace CRM.ListView.Features.DefaultListView.V1;

/// <summary>The caller's default view of a record type.</summary>
public record GetDefaultListView(string EntityType) : IQuery<ListViewDefaultResult>;

/// <summary>
/// Pins the view the caller opens a record type's list with: a saved view's id (one they can see, of that type) or
/// "builtin:&lt;name&gt;" for a built-in view of the page. A null or empty ViewKey unpins. Only the caller's own
/// preference changes: a shared view stays as its owner made it.
/// </summary>
public record SetDefaultListView(string EntityType, string? ViewKey) : ICommand<ListViewDefaultResult>;

public class SetDefaultListViewValidator : AbstractValidator<SetDefaultListView>
{
    public SetDefaultListViewValidator()
    {
        RuleFor(x => x.EntityType).NotEmpty().MaximumLength(50);
        RuleFor(x => x.ViewKey)
            .Must(k => string.IsNullOrEmpty(k) || Guid.TryParse(k, out _)
                       || (k.StartsWith(ListViewLayout.BuiltInPrefix, StringComparison.Ordinal)
                           && k.Length > ListViewLayout.BuiltInPrefix.Length && k.Length <= ListViewLayout.MaxViewKeyLength))
            .WithMessage($"The default view is a saved view's id or \"{ListViewLayout.BuiltInPrefix}<name>\" (at most {ListViewLayout.MaxViewKeyLength} characters).");
    }
}

internal static class ListViewDefaults
{
    /// <summary>A saved view's id the caller can still see, of that type; built-in keys are kept as they are.</summary>
    public static async System.Threading.Tasks.Task<bool> IsUsable(ApplicationDbContext db, string entityType, string key, string userId, CancellationToken ct)
    {
        if (!Guid.TryParse(key, out var id)) return key.StartsWith(ListViewLayout.BuiltInPrefix, StringComparison.Ordinal);
        return await db.Set<CRM.Models.ListView>().AnyAsync(v => v.Id == id && v.EntityType == entityType
            && (v.Visibility == "AllUsers" || v.OwnerId == userId), ct);
    }
}

public class GetDefaultListViewHandler : IQueryHandler<GetDefaultListView, ListViewDefaultResult>
{
    private readonly ApplicationDbContext _context;
    private readonly CRM.Shared.IRecordVisibility _visibility;
    public GetDefaultListViewHandler(ApplicationDbContext context, CRM.Shared.IRecordVisibility visibility)
    {
        _context = context;
        _visibility = visibility;
    }

    public async System.Threading.Tasks.Task<ListViewDefaultResult> Handle(GetDefaultListView request, CancellationToken cancellationToken)
    {
        var userId = (await _visibility.GetAsync(cancellationToken)).UserId;
        if (userId is null) return new(request.EntityType, null);
        var key = await _context.Set<CRM.Models.ListViewDefault>()
            .Where(d => d.UserId == userId && d.EntityType == request.EntityType)
            .Select(d => d.ViewKey).FirstOrDefaultAsync(cancellationToken);
        // A pinned view since deleted, or no longer shared, reads as no default: the page opens its first view.
        return new(request.EntityType,
            key is not null && await ListViewDefaults.IsUsable(_context, request.EntityType, key, userId, cancellationToken) ? key : null);
    }
}

public class SetDefaultListViewHandler : ICommandHandler<SetDefaultListView, ListViewDefaultResult>
{
    private readonly ApplicationDbContext _context;
    private readonly CRM.Shared.IRecordVisibility _visibility;
    public SetDefaultListViewHandler(ApplicationDbContext context, CRM.Shared.IRecordVisibility visibility)
    {
        _context = context;
        _visibility = visibility;
    }

    public async System.Threading.Tasks.Task<ListViewDefaultResult> Handle(SetDefaultListView request, CancellationToken cancellationToken)
    {
        var userId = (await _visibility.GetAsync(cancellationToken)).UserId
                     ?? throw new BuildingBlocks.Exceptions.UnauthorizedException("A signed-in user is required to pin a list view.");
        var key = string.IsNullOrWhiteSpace(request.ViewKey) ? null : request.ViewKey.Trim();
        if (key is not null && Guid.TryParse(key, out var id))
        {
            key = id.ToString();
            if (!await ListViewDefaults.IsUsable(_context, request.EntityType, key, userId, cancellationToken))
                throw new BuildingBlocks.Exceptions.NotFoundException($"No list view {key} of {request.EntityType} that you can see.");
        }

        var set = _context.Set<CRM.Models.ListViewDefault>();
        var existing = await set.FirstOrDefaultAsync(d => d.UserId == userId && d.EntityType == request.EntityType, cancellationToken);
        if (key is null)
        {
            if (existing is not null) set.Remove(existing);
        }
        else if (existing is null)
        {
            await set.AddAsync(new CRM.Models.ListViewDefault(userId, request.EntityType, key) { Id = Guid.NewGuid() }, cancellationToken);
        }
        else
        {
            existing.ViewKey = key;
        }
        return new(request.EntityType, key);
    }
}

/// <summary>GET ListViews/v1/default/{entityType} and PUT ListViews/v1/default { entityType, viewKey }.</summary>
[Route($"api/{{__tenant__}}/{Constants.ModuleName}/ListViews/v1/default")]
[ApiController]
public class DefaultListViewEndpoint : ServiceControllerBase
{
    public DefaultListViewEndpoint(ILogger<ServiceControllerBase> logger) : base(logger) { }

    [HttpGet("{entityType}")]
    public async System.Threading.Tasks.Task<IResult> Get(string __tenant__, string entityType, CancellationToken cancellationToken)
        => Results.Json(await Mediator.Send(new GetDefaultListView(entityType), cancellationToken));

    [HttpPut]
    public async System.Threading.Tasks.Task<IResult> Put(string __tenant__, [FromBody] SetDefaultListView request, CancellationToken cancellationToken)
    {
        var validResult = await HttpContext.RequestServices.GetRequiredService<IValidator<SetDefaultListView>>().ValidateAsync(request, cancellationToken);
        if (!validResult.IsValid)
        {
            validResult.AddToModelState(this.ModelState);
            return Results.BadRequest(new ValidationProblemDetails(this.ModelState));
        }
        return Results.Json(await Mediator.Send(request, cancellationToken));
    }
}
