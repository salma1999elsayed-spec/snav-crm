// CRM/Note/Features/UpdatingNote/V1/UpdateNote.cs
using Ardalis.GuardClauses;
using BuildingBlocks.Core.CQRS;
using BuildingBlocks.Core.Event;
using BuildingBlocks.Web;
using CRM.Data;
using FluentValidation;
using Microsoft.EntityFrameworkCore;

namespace CRM.Note.Features.UpdatingNote.V1;

/// <summary>Changes a note's title and body; only its author can.</summary>
public record UpdateNote(Guid Id, string Title, string? Body) : ICommand<NoteResult>, IInternalCommand;

public class UpdateNoteValidator : AbstractValidator<UpdateNote>
{
    public UpdateNoteValidator()
    {
        RuleFor(x => x.Id).NotEmpty();
        RuleFor(x => x.Title).NotEmpty().MaximumLength(255);
        RuleFor(x => x.Body).MaximumLength(32000);
    }
}

public class UpdateNoteHandler : ICommandHandler<UpdateNote, NoteResult>
{
    private readonly ApplicationDbContext _context;
    private readonly ICurrentTenantAndUserProvider _userProvider;

    public UpdateNoteHandler(ApplicationDbContext context, ICurrentTenantAndUserProvider userProvider)
    {
        _context = context;
        _userProvider = userProvider;
    }

    public async System.Threading.Tasks.Task<NoteResult> Handle(UpdateNote request, CancellationToken cancellationToken)
    {
        Guard.Against.Null(request, nameof(request));
        var note = await _context.Set<CRM.Models.Note>().FirstOrDefaultAsync(n => n.Id == request.Id, cancellationToken)
            ?? throw new BuildingBlocks.Exceptions.NotFoundException("RECORD NOT FOUND " + request.Id);

        var userId = _userProvider.GetCurrentUserId();
        if (userId != null && note.CreatedBy != userId)
            throw new BuildingBlocks.Exceptions.CustomForbiddenException("Only the author can change a note.");

        note.Title = request.Title.Trim();
        note.Body = request.Body;
        note.LastModified = DateTime.UtcNow;
        note.LastModifiedBy = userId;
        return NoteResult.From(note);
    }
}
