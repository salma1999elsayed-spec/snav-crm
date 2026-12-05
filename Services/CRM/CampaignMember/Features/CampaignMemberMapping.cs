using Mapster;

namespace CRM.CampaignMember.Features;

using App.Grpc.Protobuf.CRM.CampaignMember.v1.DTO;
using CRM.CampaignMember;
using CRM.Models;

public class CampaignMemberMapping : IRegister
{
    public void Register(TypeAdapterConfig config)
    {
        config.Default.NameMatchingStrategy(NameMatchingStrategy.Flexible);

        // Entity -> result. The Lead and Contact navigations fold into the nested result records
        // by name; they are only populated when GetAll includes them.
        config.NewConfig<CRM.Models.CampaignMember, CampaignMemberResult>()
            .Map(dest => dest.CampaignName, src => src.Campaign != null ? src.Campaign.Name : null)
            .MapToConstructor(true);

        // Result -> gRPC response. Ids and strings carry implicit conversions to StringValue; the
        // two nested records map by name through the configs below.
        config.NewConfig<LeadRes, CampaignMemberLeadRes>();
        config.NewConfig<ContactRes, CampaignMemberContactRes>();
        // CreatedAt has no implicit conversion to Timestamp; it is spelled out.
        config.NewConfig<CampaignMemberResult, CampaignMemberResponse>()
            .Map(dest => dest.CreatedAt, src => src.CreatedAt.HasValue
                ? Google.Protobuf.WellKnownTypes.Timestamp.FromDateTime(DateTime.SpecifyKind(src.CreatedAt.Value, DateTimeKind.Utc))
                : null);
    }
}
