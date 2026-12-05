// CRM/OrderLineItem/Features/UpdatingOrderLineItem/V1/UpdateOrderLineItemEndpoint.cs
using BuildingBlocks.Web;
using FluentValidation;
using Microsoft.AspNetCore.Mvc;
namespace CRM.OrderLineItem.Features.UpdatingOrderLineItem.V1
{
    [Route($"api/{{__tenant__}}/{Constants.ModuleName}/UpdateOrderLineItem/v1")]
    [ApiController]
    public class UpdateOrderLineItemEndpoint : ServiceControllerBase
    {
        public UpdateOrderLineItemEndpoint(ILogger<ServiceControllerBase> logger) : base(logger) { }
        [HttpPut]
        public async System.Threading.Tasks.Task<IResult> Put(string __tenant__, [FromBody] UpdateOrderLineItem request, CancellationToken cancellationToken)
        {
            var validResult = await HttpContext.RequestServices.GetRequiredService<IValidator<UpdateOrderLineItem>>().ValidateAsync(request, cancellationToken);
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
