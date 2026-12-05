


using CRM.CRMConfig;

namespace CRM.ActivityPriority.Features
{
    using CRM.Models;

    public record ActivityPriorityResult : HasDocCode<ActivityPriority>
    {
        public string Id { get; set; }
        public string? Code { get; set; }
        public string? Description { get; set; }
        public string? ArabicDescription { get; set; }
        
        




    }
}
