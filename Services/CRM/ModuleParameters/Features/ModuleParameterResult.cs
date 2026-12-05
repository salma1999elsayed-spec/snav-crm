using CRM.ModuleParameters.Models;
using CRM.CRMConfig;

namespace CRM.ModuleParameters.Features
{
    public record ModuleParameterResult : HasDocCode<ModuleParameter>
    {
        public Guid? Id { get; set; }
        public string? Name { get; set; }
        public string? Value { get; set; }
        public string? Description { get; set; }
        public ValueTypeModel? ValueType { get; set; }
        public bool? IsModifiable { get; set; }
    }  
}
