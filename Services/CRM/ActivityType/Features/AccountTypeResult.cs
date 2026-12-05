


using CRM.CRMConfig;

namespace CRM.ActivityType.Features
{
    using CRM.Models;

    public record ActivityTypeResult : HasDocCode<ActivityType>
    {
        public string Id { get; set; }
        public string? Code { get; set; }
        public string? Description { get; set; }
        public string? ArabicDescription { get; set; }
        
        
 



    }
}
