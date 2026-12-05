
using App.Grpc.Protobuf.crm.meeting.v1.DTO;
using CRM.Meeting.Features.CreatingMeeting.V1;
using Mapster;


namespace CRM.Meeting.Features;

public class MeetingMapping : IRegister
{
    public void Register(TypeAdapterConfig config)
    {
        config.Default.NameMatchingStrategy(NameMatchingStrategy.Flexible);
        config.NewConfig<MeetingResult, MeetingResponse>().MapToConstructor(true);
        config.NewConfig<Models.Meeting, MeetingResult>()
            .Map(dest => dest.ContactName, src => src.Contact.FullName)
            .MapToConstructor(true);

        config.NewConfig<CreateMeeting, Models.Meeting>().MapToConstructor(true);
    }
}



    