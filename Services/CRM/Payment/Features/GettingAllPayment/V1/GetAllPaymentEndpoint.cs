// CRM/Payment/Features/GettingAllPayment/V1/GetAllPaymentEndpoint.cs
using BuildingBlocks.Web;
using Microsoft.AspNetCore.Mvc;
namespace CRM.Payment.Features.GettingAllPayment.V1
{
    [Route($"api/{{__tenant__}}/{Constants.ModuleName}/GetAllPayment/v1")]
    [ApiController]
    public class GetAllPaymentEndpoint : ServiceControllerBase
    {
        public GetAllPaymentEndpoint(ILogger<ServiceControllerBase> logger) : base(logger) { }
        [HttpPost]
        public async System.Threading.Tasks.Task<IResult> Post(string __tenant__, [FromBody] GetAllPayment request, CancellationToken cancellationToken)
        {
            var result = await Mediator.Send(request, cancellationToken);
            return Results.Json(result);
        }
    }
}
