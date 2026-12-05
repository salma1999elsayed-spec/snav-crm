using Mapster;
using CRM.AccountType.Features.CreatingAccountType.V1;

using CRM.AccountType.Features.GettingByIdAccountType.V1;

namespace CRM.AccountType.Features;
using CRM.Models;

public class AccountTypeMapping : IRegister
{
    public void Register(TypeAdapterConfig config)
    {
        config.Default.NameMatchingStrategy(NameMatchingStrategy.Flexible);

        config.NewConfig<AccountType, GetByIdAccountTypeResult>().MapToConstructor(true);

        config.NewConfig<AccountType, AccountTypeResult>().MapToConstructor(true);

        config.NewConfig<CreateAccountType, AccountType>().MapToConstructor(true);
        config.NewConfig<AccountType, AccountTypeCreatedDomainEvent>().MapToConstructor(true);
        config.NewConfig<AccountType, CreateAccountTypeResult>().MapToConstructor(true);
    }
}