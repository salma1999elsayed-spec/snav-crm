// CRM/Case/Features/DeletingCase/V1/DeleteCase.cs
using Ardalis.GuardClauses;
using BuildingBlocks.Core.CQRS;
using CRM.Data;
namespace CRM.Case.Features.DeletingCase.V1;
using CRM.Models;
using Microsoft.EntityFrameworkCore;

public record DeleteCase(Guid Id) : ICommand<bool>;

/// <summary>
/// Deletes a case and nothing else. Its own links (attached articles, escalations) go with it; the
/// tasks, meetings, notes, attachments and knowledge articles logged on it stay, unlinked from it,
/// since they are the contact's and account's history too. Its contact and account are untouched.
/// Only its owner, the user who opened it, or an administrator may delete it.
/// </summary>
public class DeleteCaseHandler : ICommandHandler<DeleteCase, bool>
{
    private readonly ApplicationDbContext _context;
    private readonly ILogger<DeleteCaseHandler> _logger;
    private readonly BuildingBlocks.Web.ICurrentTenantAndUserProvider _userProvider;
    public DeleteCaseHandler(ApplicationDbContext context, ILogger<DeleteCaseHandler> logger,
        BuildingBlocks.Web.ICurrentTenantAndUserProvider userProvider)
    {
        _context = context;
        _logger = logger;
        _userProvider = userProvider;
    }

    public async System.Threading.Tasks.Task<bool> Handle(DeleteCase request, CancellationToken cancellationToken)
    {
        Guard.Against.Null(request, nameof(request));
        var entry = await _context.Set<CRM.Models.Case>().FirstOrDefaultAsync(x => x.Id == request.Id, cancellationToken);
        if (entry == null)
            throw new BuildingBlocks.Exceptions.NotFoundException("RECORD NOT FOUND " + request.Id);
        CRM.Task.ActivityOwnership.EnsureCanChange(_userProvider, entry.OwnerId, entry.CreatedBy, "delete this case");

        // Knowledge articles hold a foreign key to the case with no cascade, so the database refused
        // to delete a case one was written from; the rest only carry its id. All are kept, unlinked.
        var id = request.Id;
        foreach (var t in await _context.Set<CRM.Models.Task>().Where(x => x.CaseId == id).ToListAsync(cancellationToken)) { t.CaseId = null; }
        foreach (var a in await _context.Set<Activity>().Where(x => x.CaseId == id).ToListAsync(cancellationToken)) { a.CaseId = null; }
        foreach (var n in await _context.Set<Note>().Where(x => x.CaseId == id).ToListAsync(cancellationToken)) { n.CaseId = null; }
        foreach (var f in await _context.Set<Attachment>().Where(x => x.CaseId == id).ToListAsync(cancellationToken)) { f.CaseId = null; }
        foreach (var k in await _context.Set<KnowledgeArticle>().Where(x => x.CaseId == id).ToListAsync(cancellationToken)) { k.CaseId = null; }

        _logger.LogInformation("CommandHandler {Command}, Case {CaseId} deleted", nameof(DeleteCase), id);
        _context.Set<CRM.Models.Case>().Remove(entry);
        return true;
    }
}
