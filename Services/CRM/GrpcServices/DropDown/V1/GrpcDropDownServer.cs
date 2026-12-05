using Grpc.Core;
using MediatR;
using Newtonsoft.Json;
using App.Grpc.Protobuf.CRM.DropDown.v1;
using App.Grpc.Protobuf.CRM.DropDown.v1.DTO;
using BuildingBlocks;
using BuildingBlocks.Exceptions;
using BuildingBlocks.UtilsExtensions;
using CRM.CRMConfig.Features.DropDown.GettingAllDropDowns.V1;

namespace CRM.GrpcServices.DropDown.V1
{
    public class GrpcDropDownServer : CRMDropDowns.CRMDropDownsBase
    {
        private readonly ILogger<GrpcDropDownServer> _logger;
        private readonly IMediator _mediator;

        public GrpcDropDownServer(ILogger<GrpcDropDownServer> logger, IMediator mediator)
        {
            _logger = logger;
            _mediator = mediator;
        }

        public override async Task<DropDownListResDtoMessage> GetAllDropDowns(GetAllDropDownsRequest request, ServerCallContext context)
        {
            var res = new DropDownListResDtoMessage { Status = 200, Data = new DropDownListResDto() };
            try
            {
                var result = await _mediator.Send(new GetAllDropDowns(request.Search));
                result.Items?.ForEach(item => res.Data.Items.Add(new DropDownItemResponse
                {
                    Id = item.Id.ToString(),
                    Text = item.Text,
                    Type = item.Type,
                    IsEnabled = item.IsEnabled
                }));
            }
            catch (Exception ex)
            {
                var details = ex.GetExceptionDetails();
                _logger.LogWarning("CorrelationId:{CorrelationId}, GrpcService:{GrpcService}, Action:{Action}, tenantid:{tenantid} Exception:{Exception} StackTrace:{StackTrace}",
                    context.RequestHeaders.GetValue(AppConstants.CorrelationId), nameof(GrpcDropDownServer), nameof(GetAllDropDowns), context.RequestHeaders.GetValue(AppConstants.TenantId)?.ToString(), details, ex.StackTrace);

                if (details != null)
                {
                    res.Status = details.StatusCode;
                    res.Title = details.Title;
                    if (details.Errors != null)
                    {
                        var errorsStr = JsonConvert.SerializeObject(details.Errors);
                        JsonConvert.DeserializeObject<Dictionary<string, string[]>>(errorsStr)?.ToList().ForEach(f =>
                        {
                            res.Errors.Add(f.Key, string.Join(", ", f.Value));
                        });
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
