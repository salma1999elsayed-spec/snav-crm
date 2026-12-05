using BuildingBlocks.Core.Model;

namespace CRM.ModuleParameters.Models
{
    public record ModuleParameter : Aggregate<Guid>
    {
        public string? Name { get; set; }
        public string? Value { get; set; }
        public string? Description { get; set; }
        public ValueTypeModel? ValueType { get; set; }
        public bool? IsModifiable { get; set; } = true;
        // if the value is false, the user cannot delete this record, and
        //      cannot update it's (name or value type)
    }

    public enum ValueTypeModel
    {
        Percentage,
        Number,
        Enum,
        Boolean,
        Date
    }
}
