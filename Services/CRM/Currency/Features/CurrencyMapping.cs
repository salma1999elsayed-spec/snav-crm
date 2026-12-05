// CRM/Currency/Features/CurrencyMapping.cs
using Mapster;
using CRM.Currency.Features.CreatingCurrency.V1;
using CRM.Currency.Features.DeletingCurrency.V1;
using CRM.Currency.Features.UpdatingCurrency.V1;

namespace CRM.Currency.Features;

public class CurrencyMapping : IRegister
{
    public void Register(TypeAdapterConfig config)
    {
        config.Default.NameMatchingStrategy(NameMatchingStrategy.Flexible);

        // CurrencyResult and the domain events are positional records (no parameterless ctor).
        config.NewConfig<CRM.Models.Currency, CurrencyResult>().MapToConstructor(true);
        config.NewConfig<CRM.Models.Currency, CurrencyCreatedDomainEvent>().MapToConstructor(true);
        config.NewConfig<CRM.Models.Currency, CurrencyUpdatedDomainEvent>().MapToConstructor(true);
        config.NewConfig<CRM.Models.Currency, CurrencyDeletedDomainEvent>().MapToConstructor(true);
        config.NewConfig<CreateCurrency, CRM.Models.Currency>().MapToConstructor(true);
    }
}
