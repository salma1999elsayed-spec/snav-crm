


using CRM.CRMConfig;

namespace CRM.ActivityState.Features
{
    using CRM.Models;

    public record ActivityStateResult : HasDocCode<ActivityState>
    {
        public string Id { get; set; }
        public string? Code { get; set; }
        public string? Description { get; set; }
        public string? ArabicDescription { get; set; }
        
        




    }
}
