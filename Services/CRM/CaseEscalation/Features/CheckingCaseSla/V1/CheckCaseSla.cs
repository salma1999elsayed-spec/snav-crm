// CRM/CaseEscalation/Features/CheckingCaseSla/V1/CheckCaseSla.cs
using BuildingBlocks.Core.CQRS;
using CRM.Data;
namespace CRM.CaseEscalation.Features.CheckingCaseSla.V1;
using CRM.Models;
using Microsoft.EntityFrameworkCore;

public record CheckCaseSla() : ICommand<int>;

public class CheckCaseSlaHandler : ICommandHandler<CheckCaseSla, int>
{
    private readonly ApplicationDbContext _context;
    private readonly ILogger<CheckCaseSlaHandler> _logger;
    public CheckCaseSlaHandler(ApplicationDbContext context, ILogger<CheckCaseSlaHandler> logger)
    {
        _context = context;
        _logger = logger;
    }

    public async System.Threading.Tasks.Task<int> Handle(CheckCaseSla request, CancellationToken cancellationToken)
    {
        var now = DateTime.UtcNow;
        var overdueCases = await _context.Set<CRM.Models.Case>()
            .Where(x => x.SlaDueDate != null && x.SlaDueDate < now && x.Status != "Closed" && !x.IsEscalated)
            .ToListAsync(cancellationToken);

        foreach (var c in overdueCases)
        {
            c.IsEscalated = true;
            c.Status = "Escalated";
            var escalation = new CRM.Models.CaseEscalation(c.Id, c.OwnerId, "Manager", "SLA breach — auto-escalated", now);
            await _context.AddAsync(escalation, cancellationToken);
        }

        await _context.SaveChangesAsync(cancellationToken);
        return overdueCases.Count;
    }
}