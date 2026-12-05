using Mapster;
using CRM.Account.Features.CreatingAccount.V1;

using CRM.Account.Features.GettingByIdAccount.V1;

namespace CRM.Account.Features;

using App.Grpc.Protobuf.CRM.Account.v1.DTO;
using CRM.Models;

public class AccountMapping : IRegister
{
    public void Register(TypeAdapterConfig config)
    {
        config.Default.NameMatchingStrategy(NameMatchingStrategy.Flexible);

        config.NewConfig<Account, GetByIdAccountResult>().MapToConstructor(true);

        config.NewConfig<Account, AccountResult>().MapToConstructor(true).Ignore();

        //config.NewConfig<AccountResult, AccountResponse>().MapToConstructor(true);
        //config.NewConfig<AccountResponse, AccountResult>().MapToConstructor(true);

        //config.NewConfig<Account, AccountResponse>().MapToConstructor(true);
        //config.NewConfig<AccountResponse, Account>().MapToConstructor(true);

        // The proto carries DeactivatedAt as a Timestamp, which Mapster cannot make from a DateTime by itself.
        config.NewConfig<AccountResult, AccountResponse>()
            .Map(dest => dest.DeactivatedAt, src => src.DeactivatedAt.HasValue
                ? Google.Protobuf.WellKnownTypes.Timestamp.FromDateTime(DateTime.SpecifyKind(src.DeactivatedAt.Value, DateTimeKind.Utc))
                : null)
            .Map(dest => dest.CreatedAt, src => src.CreatedAt.HasValue
                ? Google.Protobuf.WellKnownTypes.Timestamp.FromDateTime(DateTime.SpecifyKind(src.CreatedAt.Value, DateTimeKind.Utc))
                : null);

        config.NewConfig<CreateAccount, Account>().MapToConstructor(true);
        config.NewConfig<Account, AccountCreatedDomainEvent>().MapToConstructor(true);
    }
}