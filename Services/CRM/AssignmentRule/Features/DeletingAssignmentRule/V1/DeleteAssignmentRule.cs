using Ardalis.GuardClauses;
using BuildingBlocks.Core.CQRS;
using CRM.Data;
namespace CRM.AssignmentRule.Features.DeletingAssignmentRule.V1;
using CRM.Models;
using Microsoft.EntityFrameworkCore;

public record DeleteAssignmentRule(Guid Id) : ICommand<bool>;

public class DeleteAssignmentRuleHandler : ICommandHandler<DeleteAssignmentRule, bool>
{
    private readonly ApplicationDbContext _context;
    private readonly ILogger<DeleteAssignmentRuleHandler> _logger;
    public DeleteAssignmentRuleHandler(ApplicationDbContext context, ILogger<DeleteAssignmentRuleHandler> logger)
    {
        _context = context;
        _logger = logger;
    }

    public async System.Threading.Tasks.Task<bool> Handle(DeleteAssignmentRule request, CancellationToken cancellationToken)
    {
        Guard.Against.Null(request, nameof(request));
        var entry = await _context.Set<CRM.Models.AssignmentRule>().FirstOrDefaultAsync(x => x.Id == request.Id, cancellationToken);
        if (entry == null)
            throw new BuildingBlocks.Exceptions.NotFoundException("RECORD NOT FOUND " + request.Id);

        _context.Set<CRM.Models.AssignmentRule>().Remove(entry);
        return true;
    }
}