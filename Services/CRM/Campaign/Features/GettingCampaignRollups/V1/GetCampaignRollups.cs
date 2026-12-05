using BuildingBlocks.Core.CQRS;
using CRM.Data;
using Microsoft.EntityFrameworkCore;

namespace CRM.Campaign.Features.GettingCampaignRollups.V1
{
    /// <summary>A campaign's member roll-ups.</summary>
    public record CampaignMemberRollup(int NumberOfLeads, int NumberOfConvertedLeads, int NumberOfContacts, int NumberOfResponses)
    {
        public static readonly CampaignMemberRollup None = new(0, 0, 0, 0);
    }

    /// <summary>
    /// The member roll-ups of these campaigns, counted from their members when they are read. Nothing
    /// is stored, so adding a member, changing its status or removing it shows on the campaign at
    /// once, whichever page or user made the change.
    /// </summary>
    public record GetCampaignRollups(IReadOnlyCollection<Guid> CampaignIds) : IQuery<Dictionary<Guid, CampaignMemberRollup>>;

    public class GetCampaignRollupsHandler : IQueryHandler<GetCampaignRollups, Dictionary<Guid, CampaignMemberRollup>>
    {
        private readonly ApplicationDbContext _context;

        public GetCampaignRollupsHandler(ApplicationDbContext context)
        {
            _context = context;
        }

        public async System.Threading.Tasks.Task<Dictionary<Guid, CampaignMemberRollup>> Handle(GetCampaignRollups request, CancellationToken cancellationToken)
        {
            var ids = request.CampaignIds.Where(id => id != Guid.Empty).Distinct().ToList();
            if (ids.Count == 0) return new();

            var members = await _context.Set<CRM.Models.CampaignMember>().AsNoTracking()
                .Where(m => ids.Contains(m.CampaignId))
                .Select(m => new
                {
                    m.CampaignId,
                    m.Status,
                    IsLead = m.LeadId != null,
                    IsContact = m.ContactId != null,
                    LeadConverted = m.Lead != null && m.Lead.IsConverted,
                    CampaignType = m.Campaign!.CampaignType,
                })
                .ToListAsync(cancellationToken);

            return members
                .GroupBy(m => m.CampaignId)
                .ToDictionary(g => g.Key, g => new CampaignMemberRollup(
                    NumberOfLeads: g.Count(m => m.IsLead),
                    NumberOfConvertedLeads: g.Count(m => m.IsLead && m.LeadConverted),
                    NumberOfContacts: g.Count(m => m.IsContact),
                    NumberOfResponses: g.Count(m => CampaignLinks.HasResponded(m.CampaignType, m.Status))));
        }
    }
}
