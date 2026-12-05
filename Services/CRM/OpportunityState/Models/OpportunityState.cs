using BuildingBlocks.Core.Model;

namespace CRM.OpportunityState.Models
{
    public record OpportunityState : Aggregate<Guid>
    {
        public string? Name { get; set; }
    }
}




