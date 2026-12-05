
using App.Grpc.Protobuf.crm.department.v1.DTO;
using Mapster;


namespace CRM.Department.Features;

public class DepartmentMapping : IRegister
{
    public void Register(TypeAdapterConfig config)
    {
        config.Default.NameMatchingStrategy(NameMatchingStrategy.Flexible);
        config.NewConfig<DepartmentResult, DepartmentResponse>().MapToConstructor(true);

    }
}



    