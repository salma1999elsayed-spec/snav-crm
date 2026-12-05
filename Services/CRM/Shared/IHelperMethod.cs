using BuildingBlocks.Core.Model;
using CRM.Data;
using CRM.ModuleParameters.Models;
using Microsoft.EntityFrameworkCore;


namespace CRM.Shared
{
    public interface IHelperMethod
    {
        Task<bool> CheckExistenceAsync<TEntity>(Guid id) where TEntity : Aggregate<Guid>;
        Task<string?> GetModuleParameterValueAsync(string idOrName);
        void CheckGuidAndThrowExiption(string id, string propertyName);
        string GetMeetingDuration(DateTime startDate, DateTime endDate);

    }

    public record HelperMethod : IHelperMethod
    {
        private readonly ApplicationDbContext _context;
        public HelperMethod(ApplicationDbContext context)
        {
            _context = context;
        }

        public async Task<bool> CheckExistenceAsync<TEntity>(Guid id) where TEntity : Aggregate<Guid>
        {
            return await _context.Set<TEntity>().AnyAsync(x => x.Id == id);
        }

        public void CheckGuidAndThrowExiption(string id, string propertyName)
        {
            if (!Guid.TryParse(id, out _))
            {
                throw new BuildingBlocks.Exceptions.ServiceDomainException($"{propertyName} must be a valid GUID.");
            }

        }

        public async Task<string?> GetModuleParameterValueAsync(string identifier)
        {
            ModuleParameter? moduleParameter;

            // Try to parse as Guid
            if (Guid.TryParse(identifier, out Guid guid))
            {
                moduleParameter = await CRM.ModuleParameters.WellKnownModuleParameters.WithIdOrAlias(_context.Set<ModuleParameter>(), guid)
                    .FirstOrDefaultAsync();
            }
            else
            {
                moduleParameter = await _context.Set<ModuleParameter>()
                    .FirstOrDefaultAsync(mp => mp.Name == identifier);
            }
            if (moduleParameter != null && moduleParameter.ValueType == ValueTypeModel.Boolean)
            {
                if (moduleParameter.Value == "1")
                {
                    return "true";
                }
                else
                {
                    return "false";
                }
            }

            // Return the value (or null if not found)
            return moduleParameter?.Value;
        }


        public string GetMeetingDuration(DateTime startDate, DateTime endDate)
        {
            TimeSpan duration = endDate - startDate;

            if (duration.TotalMinutes < 1)
                return "Less than a minute";

            int days = duration.Days;
            int hours = duration.Hours;
            int minutes = duration.Minutes;

            List<string> parts = new List<string>();

            if (days > 0)
                parts.Add($"{days} day{(days > 1 ? "s" : "")}");
            if (hours > 0)
                parts.Add($"{hours} hour{(hours > 1 ? "s" : "")}");
            if (minutes > 0)
                parts.Add($"{minutes} minute{(minutes > 1 ? "s" : "")}");

            return string.Join(", ", parts);
        }

    }
}
