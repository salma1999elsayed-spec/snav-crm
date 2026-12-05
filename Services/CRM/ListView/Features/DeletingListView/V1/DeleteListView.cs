using Ardalis.GuardClauses;
using BuildingBlocks.Core.CQRS;
using CRM.Data;
namespace CRM.ListView.Features.DeletingListView.V1;
using CRM.Models;
using BuildingBlocks.Web;
using Microsoft.EntityFrameworkCore;

public record DeleteListView(Guid Id) : ICommand<bool>;

public class DeleteListViewHandler : ICommandHandler<DeleteListView, bool>
{
    private readonly ApplicationDbContext _context;
    private readonly ILogger<DeleteListViewHandler> _logger;
    private readonly CRM.Shared.IRecordVisibility _visibility;
    public DeleteListViewHandler(ApplicationDbContext context, ILogger<DeleteListViewHandler> logger, CRM.Shared.IRecordVisibility visibility)
    {
        _context = context;
        _logger = logger;
        _visibility = visibility;
    }

    public async System.Threading.Tasks.Task<bool> Handle(DeleteListView request, CancellationToken cancellationToken)
    {
        Guard.Against.Null(request, nameof(request));
        var entry = await _context.Set<CRM.Models.ListView>().FirstOrDefaultAsync(x => x.Id == request.Id, cancellationToken);
        if (entry == null)
            throw new BuildingBlocks.Exceptions.NotFoundException("RECORD NOT FOUND " + request.Id);
        if (!CRM.ListView.ListViewOwnership.CanChange(entry, await _visibility.GetAsync(cancellationToken)))
            throw new BuildingBlocks.Exceptions.CustomForbiddenException("Only the owner of a list view can delete it.");

        _context.Set<CRM.Models.ListView>().Remove(entry);
        return true;
    }
}