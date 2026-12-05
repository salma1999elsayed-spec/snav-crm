using Mapster;
using CRM.Sector.Features.CreatingSector.V1;

using CRM.Sector.Features.GettingByIdSector.V1;

namespace CRM.Sector.Features;
using CRM.Models;

public class SectorMapping : IRegister
{
    public void Register(TypeAdapterConfig config)
    {
        config.Default.NameMatchingStrategy(NameMatchingStrategy.Flexible);

        config.NewConfig<Sector, GetByIdSectorResult>().MapToConstructor(true);

        config.NewConfig<Sector, SectorResult>().MapToConstructor(true);

        config.NewConfig<CreateSector, Sector>().MapToConstructor(true);
        config.NewConfig<Sector, SectorCreatedDomainEvent>().MapToConstructor(true);
        config.NewConfig<Sector, CreateSectorResult>().MapToConstructor(true);
    }
}