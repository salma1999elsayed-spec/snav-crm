// CRM/OpportunityContactRole/Features/DeletingOpportunityContactRole/V1/DeleteOpportunityContactRole.cs
using Ardalis.GuardClauses;
using BuildingBlocks.Core.CQRS;
using CRM.Data;
namespace CRM.OpportunityContactRole.Features.DeletingOpportunityContactRole.V1;
using CRM.Models;
using Microsoft.EntityFrameworkCore;

public record DeleteOpportunityContactRole(Guid Id) : ICommand<bool>;

public class DeleteOpportunityContactRoleHandler : ICommandHandler<DeleteOpportunityContactRole, bool>
{
    private readonly ApplicationDbContext _context;
    private readonly ILogger<DeleteOpportunityContactRoleHandler> _logger;
    public DeleteOpportunityContactRoleHandler(ApplicationDbContext context, ILogger<DeleteOpportunityContactRoleHandler> logger)
    {
        _context = context;
        _logger = logger;
    }

    public async System.Threading.Tasks.Task<bool> Handle(DeleteOpportunityContactRole request, CancellationToken cancellationToken)
    {
        Guard.Against.Null(request, nameof(request));
        var entry = await _context.Set<CRM.Models.OpportunityContactRole>().FirstOrDefaultAsync(x => x.Id == request.Id, cancellationToken);
        if (entry == null)
            throw new BuildingBlocks.Exceptions.NotFoundException("RECORD NOT FOUND " + request.Id);

        _context.Set<CRM.Models.OpportunityContactRole>().Remove(entry);
        return true;
    }
}