
using App.Grpc.Protobuf.crm.sendemail.v1.DTO;
using Mapster;


namespace CRM.SendEmail.Features;

public class SendEmailMapping : IRegister
{
    public void Register(TypeAdapterConfig config)
    {
        config.Default.NameMatchingStrategy(NameMatchingStrategy.Flexible);
        config.NewConfig<SendEmailResult, SendEmailResponse>().MapToConstructor(true);
        config.NewConfig<Models.SendEmail, SendEmailResult>()
            .Map(dest => dest.SenderId , src => src.CreatedBy)
            .MapToConstructor(true);

    }
}



    