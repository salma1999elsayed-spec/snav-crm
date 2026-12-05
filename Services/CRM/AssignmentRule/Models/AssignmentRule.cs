using BuildingBlocks.Core.Model;
using System.ComponentModel.DataAnnotations.Schema;

namespace CRM.Models
{
    public record AssignmentRule : Aggregate<Guid>
    {
        public string Name { get; set; }
        public string EntityType { get; set; }
        public string FieldName { get; set; }
        public string Operator { get; set; } = "Equals";
        public string FieldValue { get; set; }
        public Guid? TargetQueueId { get; set; }
        public int Priority { get; set; } = 0;
        public bool IsActive { get; set; } = true;

        public AssignmentRule(string name, string entityType, string fieldName, string @operator, string fieldValue, Guid? targetQueueId, int priority, bool isActive)
        {
            Name = name;
            EntityType = entityType;
            FieldName = fieldName;
            Operator = @operator;
            FieldValue = fieldValue;
            TargetQueueId = targetQueueId;
            Priority = priority;
            IsActive = isActive;
        }

        [ForeignKey("TargetQueueId")]
        public virtual CRM.Models.Queue? TargetQueue { get; set; }
    }
}