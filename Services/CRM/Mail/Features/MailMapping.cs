using Mapster;
using CRM.Mail.Features.CreatingMail.V1;

using CRM.Mail.Features.GettingByIdMail.V1;

namespace CRM.Mail.Features;

using App.Grpc.Protobuf.CRM.Mail.v1.DTO;
using CRM.Models;

public class MailMapping : IRegister
{
    public void Register(TypeAdapterConfig config)
    {
        config.Default.NameMatchingStrategy(NameMatchingStrategy.Flexible);

        config.NewConfig<Mail, GetByIdMailResult>().MapToConstructor(true);

        config.NewConfig<Mail, MailResult>().MapToConstructor(true);

        config.NewConfig<CreateMail, Mail>().MapToConstructor(true);
        config.NewConfig<Mail, MailCreatedDomainEvent>().MapToConstructor(true);
        config.NewConfig<Mail, CreateMailResult>().MapToConstructor(true);

        config.NewConfig<MailResult, MailResponse>()
            .Map(dest => dest.Priority, src => src.Task.TaskPriority.Description)
            .MapToConstructor(true);

    }
}