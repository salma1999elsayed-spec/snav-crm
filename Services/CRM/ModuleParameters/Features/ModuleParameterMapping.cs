using Mapster;

namespace CRM.ModuleParameters.Features;

public class ModuleParameterMapping : IRegister
{
    public void Register(TypeAdapterConfig config)
    {
        config.Default.NameMatchingStrategy(NameMatchingStrategy.Flexible);





    }
}