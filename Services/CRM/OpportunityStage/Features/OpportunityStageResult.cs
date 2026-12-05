


using CRM.CRMConfig;

namespace CRM.OpportunityStage.Features
{
    using CRM.Models;

    public record OpportunityStageResult : HasDocCode<OpportunityStage>
    {
        public string Id { get; set; }
        public string? Code { get; set; }
        public string? Description { get; set; }
        public string? ArabicDescription { get; set; }
        
        




    }
}
