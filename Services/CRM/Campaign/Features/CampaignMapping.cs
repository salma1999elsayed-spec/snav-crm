using Mapster;

namespace CRM.Campaign.Features;

using App.Grpc.Protobuf.CRM.Campaign.v1.DTO;
using CRM.Models;

public class CampaignMapping : IRegister
{
    public void Register(TypeAdapterConfig config)
    {
        config.Default.NameMatchingStrategy(NameMatchingStrategy.Flexible);

        // Entity -> result record (matches by name through the constructor).
        config.NewConfig<CRM.Models.Campaign, CampaignResult>().MapToConstructor(true);

        // Result -> gRPC response. The protobuf wrapper types (StringValue, Int32Value,
        // DoubleValue, BoolValue) carry implicit conversions from their primitives, so strings,
        // the id, NumSent and IsActive map themselves. Only the two cases without an implicit
        // conversion are spelled out: DateTime? -> Timestamp, and decimal? -> DoubleValue (there
        // is no decimal->double implicit, so it is converted here).
        config.NewConfig<CampaignResult, CampaignResponse>()
            .Map(dest => dest.CreatedAt, src => src.CreatedAt.HasValue
                ? Google.Protobuf.WellKnownTypes.Timestamp.FromDateTime(DateTime.SpecifyKind(src.CreatedAt.Value, DateTimeKind.Utc))
                : null)
            .Map(dest => dest.StartDate,
                src => src.StartDate.HasValue
                    ? Google.Protobuf.WellKnownTypes.Timestamp.FromDateTime(src.StartDate.Value.ToUniversalTime())
                    : null)
            .Map(dest => dest.EndDate,
                src => src.EndDate.HasValue
                    ? Google.Protobuf.WellKnownTypes.Timestamp.FromDateTime(src.EndDate.Value.ToUniversalTime())
                    : null)
            .Map(dest => dest.BudgetedCost,
                src => src.BudgetedCost.HasValue ? (double?)(double)src.BudgetedCost.Value : null)
            .Map(dest => dest.ActualCost,
                src => src.ActualCost.HasValue ? (double?)(double)src.ActualCost.Value : null)
            .Map(dest => dest.ExpectedRevenue,
                src => src.ExpectedRevenue.HasValue ? (double?)(double)src.ExpectedRevenue.Value : null);
    }
}
