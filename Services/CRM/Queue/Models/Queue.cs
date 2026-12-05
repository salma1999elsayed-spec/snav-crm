using BuildingBlocks.Core.Model;

namespace CRM.Models
{
    public record Queue : Aggregate<Guid>
    {
        public string Name { get; set; }
        public string? Description { get; set; }
        public bool IsActive { get; set; } = true;
        /// <summary>The record types the queue can own ("Supported Objects"), comma-separated: "lead,case".</summary>
        public string? SupportedObjects { get; set; }

        public Queue(string name, string? description, bool isActive)
        {
            Name = name;
            Description = description;
            IsActive = isActive;
        }

        public virtual ICollection<CRM.Models.QueueMember> QueueMembers { get; set; } = new List<CRM.Models.QueueMember>();
    }
}