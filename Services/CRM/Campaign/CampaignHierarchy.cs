using CRM.Data;
using Microsoft.EntityFrameworkCore;

namespace CRM.Campaign;

/// <summary>
/// The rules of the campaign hierarchy: a parent campaign must exist, and a campaign cannot sit
/// under itself or under one of its own sub-campaigns, which would make the hierarchy a loop and
/// every rollup over it endless.
/// </summary>
public static class CampaignHierarchy
{
    /// <summary>Throws a ValidationException when <paramref name="parentId"/> cannot be the parent of <paramref name="campaignId"/>.</summary>
    public static async System.Threading.Tasks.Task EnsureValidParentAsync(ApplicationDbContext context, Guid campaignId, Guid? parentId, CancellationToken cancellationToken)
    {
        if (!parentId.HasValue) { return; }
        if (parentId.Value == campaignId)
        {
            throw new BuildingBlocks.Exceptions.ValidationException("A campaign cannot be its own parent.");
        }
        var parents = await context.Set<CRM.Models.Campaign>()
            .Select(c => new { c.Id, c.ParentCampaignId })
            .ToDictionaryAsync(c => c.Id, c => c.ParentCampaignId, cancellationToken);
        if (!parents.ContainsKey(parentId.Value))
        {
            throw new BuildingBlocks.Exceptions.ValidationException("The parent campaign does not exist.");
        }
        // Up from the new parent: reaching this campaign means the parent is one of its sub-campaigns.
        var current = parentId;
        var seen = new HashSet<Guid>();
        while (current.HasValue && seen.Add(current.Value))
        {
            if (current.Value == campaignId)
            {
                throw new BuildingBlocks.Exceptions.ValidationException("A campaign cannot be placed under one of its own sub-campaigns.");
            }
            current = parents.TryGetValue(current.Value, out var next) ? next : null;
        }
    }
}
