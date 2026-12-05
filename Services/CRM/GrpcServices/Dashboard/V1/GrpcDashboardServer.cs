

using BuildingBlocks.Exceptions;
using BuildingBlocks;
using BuildingBlocks.UtilsExtensions;
using Grpc.Core;
using MediatR;
using App.Grpc.Protobuf.crm.dashboard.v1;
using App.Grpc.Protobuf.crm.dashboard.v1.DTO;
using App.Grpc.Protobuf.Common.v1.DTO;
using CRM.Dashboard.Features.GettingDashboard.V1;


namespace CRM.GrpcServices.Dashboard.V1
{
    public class GrpcDashboardServer : CRMDashboard.CRMDashboardBase
    {
        private readonly ILogger<GrpcDashboardServer> _logger;
        private readonly IMediator _mediator;
        private readonly IMapper _mapper;

        public GrpcDashboardServer(ILogger<GrpcDashboardServer> logger, IMediator mediator, IMapper mapper)
        {
            _logger = logger;
            _mediator = mediator;
            _mapper = mapper;
        }


        // The totals of the dashboard, home and analytics pages, counted in the database for the filters given.
        public override async Task<SummaryResDtoMessage> GetSummary(GetSummaryRequest request, ServerCallContext context)
        {
            var res = new SummaryResDtoMessage { Status = 200 };
            try
            {
                static Guid? Id(string? value) => Guid.TryParse(value, out var id) ? id : null;
                var r = await _mediator.Send(new CRM.Dashboard.Features.GettingSummary.V1.GetSummary(
                    request.DateFrom?.ToDateTime(), request.DateTo?.ToDateTime(), Id(request.SectorId), request.OwnerId,
                    Id(request.OpportunityStageId), Id(request.LeadStateId), request.Country));

                static SummaryGroup Group(CRM.Dashboard.Features.GettingSummary.V1.SummaryGroupResult g) =>
                    new() { Key = g.Key, Label = g.Label, Count = g.Count, Amount = (double)g.Amount, Converted = g.Converted };
                var data = new SummaryDto
                {
                    OpportunityCount = r.OpportunityCount,
                    OpenCount = r.OpenCount,
                    OpenAmount = (double)r.OpenAmount,
                    WonCount = r.WonCount,
                    WonAmount = (double)r.WonAmount,
                    LostCount = r.LostCount,
                    PastCloseDateCount = r.PastCloseDateCount,
                    AverageSalesCycleDays = r.AverageSalesCycleDays,
                    LeadCount = r.LeadCount,
                    ConvertedLeadCount = r.ConvertedLeadCount,
                    NewLeadCount = r.NewLeadCount,
                    AccountCount = r.AccountCount,
                    ContactCount = r.ContactCount,
                    AccountsWithDeals = r.AccountsWithDeals,
                    RepeatAccounts = r.RepeatAccounts,
                    ActiveAccounts90D = r.ActiveAccounts90d,
                    ActivityCount = r.ActivityCount,
                    CompletedActivityCount = r.CompletedActivityCount,
                    LostAmount = (double)r.LostAmount,
                    Discount = new SummaryDiscount
                    {
                        ComparedLines = r.Discount.ComparedLines,
                        DiscountedLines = r.Discount.DiscountedLines,
                        PremiumLines = r.Discount.PremiumLines,
                        AverageDeviationPct = r.Discount.AverageDeviationPct,
                    },
                    ActiveProductCount = r.ActiveProductCount,
                    ActivePriceBookCount = r.ActivePriceBookCount,
                };
                data.PipelineByStage.AddRange(r.PipelineByStage.Select(Group));
                data.LeadsByStatus.AddRange(r.LeadsByStatus.Select(Group));
                data.LeadsBySource.AddRange(r.LeadsBySource.Select(Group));
                data.RevenueTrend.AddRange(r.RevenueTrend.Select(m => new SummaryMonth
                {
                    Year = m.Year, Month = m.Month, WonAmount = (double)m.WonAmount, OpenedAmount = (double)m.OpenedAmount,
                }));
                data.TopDeals.AddRange(r.TopDeals.Select(d => new SummaryDeal
                {
                    Id = d.Id.ToString(),
                    Name = d.Name,
                    AccountId = d.AccountId?.ToString(),
                    AccountName = d.AccountName,
                    Stage = d.Stage,
                    Amount = (double)d.Amount,
                    CloseDate = d.CloseDate.HasValue ? d.CloseDate.Value.ToProtobufTimestampForceUtc() : null,
                }));
                data.Countries.AddRange(r.Countries);
                data.TopWonAccounts.AddRange(r.TopWonAccounts.Select(Group));
                data.OpportunitiesBySource.AddRange(r.OpportunitiesBySource.Select(Group));
                data.RevenueByFamily.AddRange(r.RevenueByFamily.Select(Group));
                data.PriceBooks.AddRange(r.PriceBooks.Select(b => new SummaryPriceBook
                {
                    PriceBookId = b.PriceBookId.ToString(), Name = b.Name, IsStandard = b.IsStandard,
                    OpportunityCount = b.OpportunityCount, Revenue = (double)b.Revenue,
                }));
                data.TopProducts.AddRange(r.TopProducts.Select(p => new SummaryProduct
                {
                    ProductId = p.ProductId.ToString(), Name = p.Name, Family = p.Family,
                    Quantity = (double)p.Quantity, Revenue = (double)p.Revenue,
                }));
                res.Data = data;
            }
            catch (Exception ex)
            {
                CRM.GrpcServices.GrpcErrorReply.Fill(ex, _logger, context, nameof(GrpcDashboardServer), nameof(GetSummary), s => res.Status = s, t => res.Title = t, res.Errors);
            }
            return res;
        }

        public override async Task<DashboardResDtoMessage> GetDashboard(GetChartRequest request, ServerCallContext context)
        {
            var res = new DashboardResDtoMessage() { Status = 200 };
            try
            {

                var req = new GetTheDashboard(
                     request.StartDate!= null ? request.StartDate.ToDateTime() : default,
                    request.EndDate != null ? request.EndDate.ToDateTime() : default
                    );


                var result = await _mediator.Send(req);
                var pr = new DashboardResponse();

                if (result != null)
                {
                    if (result.Metrics != null)
                    {
                        foreach (var item in result.Metrics)
                        {
                            if (item != null)
                            {
                                pr.Metrics.Add(new DashboardMetric
                                {
                                    Name = item.Name,
                                    Value = item.Value
                                });
                            }
                        }
                    }

                    if (result.Charts != null)
                    {
                        foreach (var item in result.Charts)
                        {
                            if (item != null)
                            {
                                DashboardChart chart = new DashboardChart
                                {
                                    Name = item.Name,
                                    TotalCount = item.TotalCount
                                };

                                if (item.Data != null)
                                {
                                    foreach (var data in item.Data)
                                    {
                                        if (data != null)
                                        {
                                            chart.Data.Add(new ChartData
                                            {
                                                Label = data.Label,
                                                Value = data.Value
                                            });
                                        }
                                    }
                                }

                                pr.Charts.Add(chart);
                            }
                        }
                    }
                }


                res.Data = pr;

            }
            catch (Exception ex)
            {

                var details = ex.GetExceptionDetails();
                _logger.LogWarning("CorrelationId:{CorrelationId}, GrpcService:{GrpcService}, Action:{Action}, tenantid:{tenantid} Exception:{Exception} StackTrace:{StackTrace}", context.RequestHeaders.GetValue(AppConstants.CorrelationId), nameof(GrpcDashboardServer), nameof(GetDashboard), context.RequestHeaders.GetValue(AppConstants.TenantId)?.ToString(), details, ex.StackTrace);

                if (details != null)
                {
                    res.Status = details.StatusCode;
                    res.Title = details.Title;
                    if (details.Errors is not null)
                    {
                        var errosStr = Newtonsoft.Json.JsonConvert.SerializeObject(details.Errors);

                        Newtonsoft.Json.JsonConvert.DeserializeObject<Dictionary<string, string[]>>(errosStr).ToList()
                            .ForEach(f =>
                            {
                                res.Errors.Add(f.Key, string.Join(", ", f.Value));
                            })
                            ;
                    }
                    else
                        res.Errors.Add(details.Title, details.Detail);
                }
                else
                    res.Errors.Add("ex", ex.Message);

            }
            return res;
        }



    }
}


