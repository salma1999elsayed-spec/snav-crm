// CRM/Campaign/Features/DeletingCampaign/V1/DeleteCampaign.cs
using Ardalis.GuardClauses;
using BuildingBlocks.Core.CQRS;
using CRM.Data;
namespace CRM.Campaign.Features.DeletingCampaign.V1;
using CRM.Models;
using Microsoft.EntityFrameworkCore;

public record DeleteCampaign(Guid Id) : ICommand<bool>;

public class DeleteCampaignHandler : ICommandHandler<DeleteCampaign, bool>
{
    private readonly ApplicationDbContext _context;
    private readonly ILogger<DeleteCampaignHandler> _logger;
    public DeleteCampaignHandler(ApplicationDbContext context, ILogger<DeleteCampaignHandler> logger)
    {
        _context = context;
        _logger = logger;
    }

    public async System.Threading.Tasks.Task<bool> Handle(DeleteCampaign request, CancellationToken cancellationToken)
    {
        Guard.Against.Null(request, nameof(request));
        var entry = await _context.Set<CRM.Models.Campaign>().FirstOrDefaultAsync(x => x.Id == request.Id, cancellationToken);
        if (entry == null)
            throw new BuildingBlocks.Exceptions.NotFoundException("RECORD NOT FOUND " + request.Id);

        // Leads that named it as their Primary Campaign Source no longer point at a campaign that is gone.
        var leads = await _context.Set<CRM.Models.Lead>().Where(l => l.PrimaryCampaignId == request.Id).ToListAsync(cancellationToken);
        leads.ForEach(l => l.PrimaryCampaignId = null);
        _context.Set<CRM.Models.Campaign>().Remove(entry);
        return true;
    }
}