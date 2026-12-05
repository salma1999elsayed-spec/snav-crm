using Ardalis.GuardClauses;
using BuildingBlocks.Core.CQRS;
using CRM.Data;
namespace CRM.CampaignMember.Features.DeletingCampaignMember.V1;
using CRM.Models;
using Microsoft.EntityFrameworkCore;

public record DeleteCampaignMember(Guid Id) : ICommand<bool>;

public class DeleteCampaignMemberHandler : ICommandHandler<DeleteCampaignMember, bool>
{
    private readonly ApplicationDbContext _context;
    private readonly ILogger<DeleteCampaignMemberHandler> _logger;
    public DeleteCampaignMemberHandler(ApplicationDbContext context, ILogger<DeleteCampaignMemberHandler> logger)
    {
        _context = context;
        _logger = logger;
    }

    public async System.Threading.Tasks.Task<bool> Handle(DeleteCampaignMember request, CancellationToken cancellationToken)
    {
        Guard.Against.Null(request, nameof(request));
        var entry = await _context.Set<CRM.Models.CampaignMember>().FirstOrDefaultAsync(x => x.Id == request.Id, cancellationToken);
        if (entry == null)
            throw new BuildingBlocks.Exceptions.NotFoundException("RECORD NOT FOUND " + request.Id);

        _context.Set<CRM.Models.CampaignMember>().Remove(entry);
        return true;
    }
}