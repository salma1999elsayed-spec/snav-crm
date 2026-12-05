// CRM/OrderLineItem/Features/CreatingOrderLineItem/V1/CreateOrderLineItemEndpoint.cs
using BuildingBlocks.Web;
using FluentValidation;
using Microsoft.AspNetCore.Mvc;
namespace CRM.OrderLineItem.Features.CreatingOrderLineItem.V1
{
    [Route($"api/{{__tenant__}}/{Constants.ModuleName}/CreateOrderLineItem/v1")]
    [ApiController]
    public class CreateOrderLineItemEndpoint : ServiceControllerBase
    {
        public CreateOrderLineItemEndpoint(ILogger<ServiceControllerBase> logger) : base(logger) { }
        [HttpPost]
        public async System.Threading.Tasks.Task<IResult> Post(string __tenant__, [FromBody] CreateOrderLineItem request, CancellationToken cancellationToken)
        {
            var validResult = await HttpContext.RequestServices.GetRequiredService<IValidator<CreateOrderLineItem>>().ValidateAsync(request, cancellationToken);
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
