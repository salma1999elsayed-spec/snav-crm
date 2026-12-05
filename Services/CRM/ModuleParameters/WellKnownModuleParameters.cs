using BuildingBlocks.CRM.StaticDetails.Shared;
using CRM.ModuleParameters.Models;

namespace CRM.ModuleParameters
{
    /// <summary>
    /// Module parameters that callers (the web client, validations) ask for by a well-known id. Only the tenant
    /// seeded first holds that id; every other tenant's row has its own seed id. So a lookup by a well-known id also
    /// matches the tenant's row with the parameter's name, and the tenant filter keeps it to the current tenant.
    /// </summary>
    public static class WellKnownModuleParameters
    {
        private static readonly IReadOnlyDictionary<Guid, string> NamesById = new Dictionary<Guid, string>
        {
            [Guid.Parse(SdModuleParameterId.IsLinkedWithSNavCompany)] = SdModuleParameterName.IsLinkedWithSNavCompany,
        };

        /// <summary>The parameter with this id; for a well-known id, the tenant's parameter of that name.</summary>
        public static IQueryable<ModuleParameter> WithIdOrAlias(this IQueryable<ModuleParameter> query, Guid id) =>
            NamesById.TryGetValue(id, out var name)
                ? query.Where(p => p.Id == id || p.Name == name).OrderByDescending(p => p.Id == id)
                : query.Where(p => p.Id == id);
    }
}
