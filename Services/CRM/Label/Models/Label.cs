using BuildingBlocks.Core.Model;

namespace CRM.Models
{
    public record Label : Aggregate<Guid>
    {
        public string Name { get; set; }
        public string? Color { get; set; }
        public bool IsActive { get; set; } = true;

        public Label(string name, string? color, bool isActive)
        {
            Name = name;
            Color = color;
            IsActive = isActive;
        }

        public virtual ICollection<CRM.Models.LabelAssignment> LabelAssignments { get; set; } = new List<CRM.Models.LabelAssignment>();
    }
}