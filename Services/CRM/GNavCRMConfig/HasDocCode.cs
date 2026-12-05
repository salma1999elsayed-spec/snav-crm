using System.Reflection;

namespace CRM.CRMConfig
{
    public record HasDocCode<TEntity>
    {
        public string docCode { get => typeof(TEntity).GetCustomAttribute<DocCodeAttribute>()?.Name ?? "UNKNOWN"; }
    }
}
