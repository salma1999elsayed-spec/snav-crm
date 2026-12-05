


using CRM.CRMConfig;

namespace CRM.TaskPriority.Features
{
    using CRM.Models;

    public record TaskPriorityResult : HasDocCode<TaskPriority>
    {
        public string Id { get; set; }
        public string? Code { get; set; }
        public string? Description { get; set; }
        public string? ArabicDescription { get; set; }
        
        




    }
}
