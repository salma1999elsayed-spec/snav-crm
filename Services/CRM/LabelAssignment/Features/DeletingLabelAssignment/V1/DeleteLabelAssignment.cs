using Ardalis.GuardClauses;
using BuildingBlocks.Core.CQRS;
using CRM.Data;
namespace CRM.LabelAssignment.Features.DeletingLabelAssignment.V1;
using CRM.Models;
using Microsoft.EntityFrameworkCore;

public record DeleteLabelAssignment(Guid Id) : ICommand<bool>;

public class DeleteLabelAssignmentHandler : ICommandHandler<DeleteLabelAssignment, bool>
{
    private readonly ApplicationDbContext _context;
    private readonly ILogger<DeleteLabelAssignmentHandler> _logger;
    public DeleteLabelAssignmentHandler(ApplicationDbContext context, ILogger<DeleteLabelAssignmentHandler> logger)
    {
        _context = context;
        _logger = logger;
    }

    public async System.Threading.Tasks.Task<bool> Handle(DeleteLabelAssignment request, CancellationToken cancellationToken)
    {
        Guard.Against.Null(request, nameof(request));
        var entry = await _context.Set<CRM.Models.LabelAssignment>().FirstOrDefaultAsync(x => x.Id == request.Id, cancellationToken);
        if (entry == null)
            throw new BuildingBlocks.Exceptions.NotFoundException("RECORD NOT FOUND " + request.Id);
        await CRM.LabelAssignment.ConvertedLeadLabels.EnsureNotConvertedAsync(_context, entry.LeadId, cancellationToken);

        _context.Set<CRM.Models.LabelAssignment>().Remove(entry);
        return true;
    }
}