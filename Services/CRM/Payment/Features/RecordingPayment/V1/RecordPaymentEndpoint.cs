// CRM/Payment/Features/RecordingPayment/V1/RecordPaymentEndpoint.cs
using BuildingBlocks.Web;
using FluentValidation;
using Microsoft.AspNetCore.Mvc;
namespace CRM.Payment.Features.RecordingPayment.V1
{
    [Route($"api/{{__tenant__}}/{Constants.ModuleName}/RecordPayment/v1")]
    [ApiController]
    public class RecordPaymentEndpoint : ServiceControllerBase
    {
        public RecordPaymentEndpoint(ILogger<ServiceControllerBase> logger) : base(logger) { }
        [HttpPost]
        public async System.Threading.Tasks.Task<IResult> Post(string __tenant__, [FromBody] RecordPayment request, CancellationToken cancellationToken)
        {
            var validResult = await HttpContext.RequestServices.GetRequiredService<IValidator<RecordPayment>>().ValidateAsync(request, cancellationToken);
            if (!validResult.IsValid)
            {
                validResult.AddToModelState(this.ModelState);
                return Results.BadRequest(new ValidationProblemDetails(this.ModelState));
            }
            var result = await Mediator.Send(request, cancellationToken);
            return Results.Json(result);
        }
    }
}
