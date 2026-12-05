// CRM/TaskComment/Features/DeletingTaskComment/V1/DeleteTaskComment.cs
using Ardalis.GuardClauses;
using BuildingBlocks.Core.CQRS;
using BuildingBlocks.Core.Event;
using BuildingBlocks.Web;
using CRM.Data;
using Microsoft.EntityFrameworkCore;

namespace CRM.TaskComment.Features.DeletingTaskComment.V1;

/// <summary>Deletes a comment; only its author can.</summary>
public record DeleteTaskComment(Guid Id) : ICommand<bool>, IInternalCommand;

public class DeleteTaskCommentHandler : ICommandHandler<DeleteTaskComment, bool>
{
    private readonly ApplicationDbContext _context;
    private readonly ICurrentTenantAndUserProvider _userProvider;

    public DeleteTaskCommentHandler(ApplicationDbContext context, ICurrentTenantAndUserProvider userProvider)
    {
        _context = context;
        _userProvider = userProvider;
    }

    public async System.Threading.Tasks.Task<bool> Handle(DeleteTaskComment request, CancellationToken cancellationToken)
    {
        Guard.Against.Null(request, nameof(request));
        var entry = await _context.Set<CRM.Models.TaskComment>().FirstOrDefaultAsync(c => c.Id == request.Id, cancellationToken)
            ?? throw new BuildingBlocks.Exceptions.NotFoundException("RECORD NOT FOUND " + request.Id);

        var userId = _userProvider.GetCurrentUserId();
        if (userId != null && entry.CreatedBy != userId)
            throw new BuildingBlocks.Exceptions.CustomForbiddenException("Only the author can delete a comment.");

        _context.Set<CRM.Models.TaskComment>().Remove(entry);
        return true;
    }
}
