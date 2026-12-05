
using App.Grpc.Protobuf.crm.usermanagement.v1.DTO;
using Mapster;


namespace CRM.UserManagement.Features;

public class UserManagementMapping : IRegister
{
    public void Register(TypeAdapterConfig config)
    {
        config.Default.NameMatchingStrategy(NameMatchingStrategy.Flexible);
        config.NewConfig<UserManagementResult, UserManagementResponse>().MapToConstructor(true);

    }
}



    