using Mapster;
using CRM.Contact.Features.CreatingContact.V1;

using CRM.Contact.Features.GettingByIdContact.V1;

namespace CRM.Contact.Features;

using App.Grpc.Protobuf.CRM.Contact.v1.DTO;
using CRM.Contact.Features.UpdatingContact.V1;
using CRM.Models;
using System.Diagnostics.Contracts;

public class ContactMapping : IRegister
{
    public void Register(TypeAdapterConfig config)
    {
        config.Default.NameMatchingStrategy(NameMatchingStrategy.Flexible);

        config.NewConfig<Contact, GetByIdContactResult>().MapToConstructor(true);

        config.NewConfig<Contact, ContactResult>().MapToConstructor(true);

        config.NewConfig<CreateContact, Contact>().MapToConstructor(true);
        config.NewConfig<Contact, ContactCreatedDomainEvent>().MapToConstructor(true);
        config.NewConfig<Contact, CreateContactResult>().MapToConstructor(true);
        config.NewConfig<UpdateContactResult, ContactResponse>().Map(dest => dest.Account, src => src.Account.Description)
            .Map(dest => dest.DeactivatedAt, src => src.DeactivatedAt.HasValue
                ? Google.Protobuf.WellKnownTypes.Timestamp.FromDateTime(DateTime.SpecifyKind(src.DeactivatedAt.Value, DateTimeKind.Utc))
                : null)
            .Map(dest => dest.LastModifiedAt, src => src.LastModified.HasValue
                ? Google.Protobuf.WellKnownTypes.Timestamp.FromDateTime(DateTime.SpecifyKind(src.LastModified.Value, DateTimeKind.Utc))
                : null)
            .MapToConstructor(true);

        config.NewConfig<ContactResult, ContactResponse>()
            .Map(dest => dest.Account, src => src.Account.Description)
            .Map(dest => dest.CreatedAt, src => src.CreatedAt.HasValue
                ? Google.Protobuf.WellKnownTypes.Timestamp.FromDateTime(DateTime.SpecifyKind(src.CreatedAt.Value, DateTimeKind.Utc))
                : null)
            .Map(dest => dest.DeactivatedAt, src => src.DeactivatedAt.HasValue
                ? Google.Protobuf.WellKnownTypes.Timestamp.FromDateTime(DateTime.SpecifyKind(src.DeactivatedAt.Value, DateTimeKind.Utc))
                : null)
            .Map(dest => dest.LastModifiedAt, src => src.LastModified.HasValue
                ? Google.Protobuf.WellKnownTypes.Timestamp.FromDateTime(DateTime.SpecifyKind(src.LastModified.Value, DateTimeKind.Utc))
                : null)
            .MapToConstructor(true);

    }
}