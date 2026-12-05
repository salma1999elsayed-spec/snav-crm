// CRM/Payment/Features/DeletingPayment/V1/DeletePaymentEndpoint.cs
using BuildingBlocks.Web;
using Microsoft.AspNetCore.Mvc;
namespace CRM.Payment.Features.DeletingPayment.V1
{
    [Route($"api/{{__tenant__}}/{Constants.ModuleName}/DeletePayment/v1")]
    [ApiController]
    public class DeletePaymentEndpoint : ServiceControllerBase
    {
        public DeletePaymentEndpoint(ILogger<ServiceControllerBase> logger) : base(logger) { }
        [HttpPost]
        public async System.Threading.Tasks.Task<IResult> Post(string __tenant__, [FromBody] DeletePayment request, CancellationToken cancellationToken)
        {
            var result = await Mediator.Send(request, cancellationToken);
            return Results.Json(result);
        }
    }
}
