// CRM/Note/Features/DeletingNote/V1/DeleteNote.cs
using Ardalis.GuardClauses;
using BuildingBlocks.Core.CQRS;
using BuildingBlocks.Core.Event;
using BuildingBlocks.Web;
using CRM.Data;
using Microsoft.EntityFrameworkCore;

namespace CRM.Note.Features.DeletingNote.V1;

/// <summary>Deletes a note; only its author can.</summary>
public record DeleteNote(Guid Id) : ICommand<bool>, IInternalCommand;

public class DeleteNoteHandler : ICommandHandler<DeleteNote, bool>
{
    private readonly ApplicationDbContext _context;
    private readonly ICurrentTenantAndUserProvider _userProvider;

    public DeleteNoteHandler(ApplicationDbContext context, ICurrentTenantAndUserProvider userProvider)
    {
        _context = context;
        _userProvider = userProvider;
    }

    public async System.Threading.Tasks.Task<bool> Handle(DeleteNote request, CancellationToken cancellationToken)
    {
        Guard.Against.Null(request, nameof(request));
        var note = await _context.Set<CRM.Models.Note>().FirstOrDefaultAsync(n => n.Id == request.Id, cancellationToken)
            ?? throw new BuildingBlocks.Exceptions.NotFoundException("RECORD NOT FOUND " + request.Id);

        var userId = _userProvider.GetCurrentUserId();
        if (userId != null && note.CreatedBy != userId)
            throw new BuildingBlocks.Exceptions.CustomForbiddenException("Only the author can delete a note.");

        _context.Set<CRM.Models.Note>().Remove(note);
        return true;
    }
}
