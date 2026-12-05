// CRM/Note/Features/CreatingNote/V1/CreateNote.cs
using Ardalis.GuardClauses;
using BuildingBlocks.Core.CQRS;
using BuildingBlocks.Core.Event;
using BuildingBlocks.Web;
using CRM.Data;
using FluentValidation;

namespace CRM.Note.Features.CreatingNote.V1;

public record CreateNote(string Title, string? Body, NoteRecord Record) : ICommand<NoteResult>, IInternalCommand;

public class CreateNoteValidator : AbstractValidator<CreateNote>
{
    public CreateNoteValidator()
    {
        RuleFor(x => x.Title).NotEmpty().MaximumLength(255);
        RuleFor(x => x.Body).MaximumLength(32000);
        RuleFor(x => x.Record.Count).Equal(1)
            .WithMessage("A note belongs to exactly one record (Lead, Contact, Account, Opportunity, Campaign or Case).");
    }
}

public class CreateNoteHandler : ICommandHandler<CreateNote, NoteResult>
{
    private readonly ApplicationDbContext _context;
    private readonly ICurrentTenantAndUserProvider _userProvider;

    public CreateNoteHandler(ApplicationDbContext context, ICurrentTenantAndUserProvider userProvider)
    {
        _context = context;
        _userProvider = userProvider;
    }

    public async System.Threading.Tasks.Task<NoteResult> Handle(CreateNote request, CancellationToken cancellationToken)
    {
        Guard.Against.Null(request, nameof(request));
        var r = request.Record;
        var userId = _userProvider.GetCurrentUserId() ?? "0";
        var note = new CRM.Models.Note(request.Title.Trim(), request.Body,
            r.LeadId, r.ContactId, r.AccountId, r.OpportunityId, r.CampaignId, r.CaseId)
        {
            Id = Guid.NewGuid(),
            CreatedBy = userId,
            CreatedAt = DateTime.UtcNow,
            LastModifiedBy = userId,
        };
        await _context.AddAsync(note, cancellationToken);
        return NoteResult.From(note);
    }
}
