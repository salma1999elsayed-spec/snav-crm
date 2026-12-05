// CRM/Note/Features/GettingAllNote/V1/GetAllNote.cs
using BuildingBlocks.Core.CQRS;
using CRM.Data;
using FluentValidation;
using Microsoft.EntityFrameworkCore;

namespace CRM.Note.Features.GettingAllNote.V1;

/// <summary>The notes of one record, newest first.</summary>
public record GetAllNote(NoteRecord Record) : IQuery<System.Collections.Generic.List<NoteResult>>;

public class GetAllNoteValidator : AbstractValidator<GetAllNote>
{
    public GetAllNoteValidator()
    {
        // Without a record every note in the tenant would come back.
        RuleFor(x => x.Record.Count).Equal(1).WithMessage("Name the one record whose notes to list.");
    }
}

public class GetAllNoteHandler : IQueryHandler<GetAllNote, System.Collections.Generic.List<NoteResult>>
{
    private readonly ApplicationDbContext _context;

    public GetAllNoteHandler(ApplicationDbContext context)
    {
        _context = context;
    }

    public async System.Threading.Tasks.Task<System.Collections.Generic.List<NoteResult>> Handle(GetAllNote request, CancellationToken cancellationToken)
    {
        var r = request.Record;
        if (r.Count != 1) return new();
        var query = _context.Set<CRM.Models.Note>().AsQueryable();
        if (r.LeadId.HasValue) query = query.Where(n => n.LeadId == r.LeadId);
        if (r.ContactId.HasValue) query = query.Where(n => n.ContactId == r.ContactId);
        if (r.AccountId.HasValue) query = query.Where(n => n.AccountId == r.AccountId);
        if (r.OpportunityId.HasValue) query = query.Where(n => n.OpportunityId == r.OpportunityId);
        if (r.CampaignId.HasValue) query = query.Where(n => n.CampaignId == r.CampaignId);
        if (r.CaseId.HasValue) query = query.Where(n => n.CaseId == r.CaseId);
        var rows = await query.OrderByDescending(n => n.CreatedAt).ToListAsync(cancellationToken);
        return rows.Select(NoteResult.From).ToList();
    }
}
