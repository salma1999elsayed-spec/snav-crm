


using CRM.CRMConfig;

namespace CRM.OpportunityType.Features
{
    using CRM.Models;

    public record OpportunityTypeResult : HasDocCode<OpportunityType>
    {
        public string Id { get; set; }
        public string? Code { get; set; }
        public string? Description { get; set; }
        public string? ArabicDescription { get; set; }
        
        




    }
}
