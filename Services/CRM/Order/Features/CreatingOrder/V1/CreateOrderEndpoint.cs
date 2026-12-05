// CRM/Order/Features/CreatingOrder/V1/CreateOrderEndpoint.cs
using BuildingBlocks.Web;
using FluentValidation;
using Microsoft.AspNetCore.Mvc;
namespace CRM.Order.Features.CreatingOrder.V1
{
    [Route($"api/{{__tenant__}}/{Constants.ModuleName}/CreateOrder/v1")]
    [ApiController()]
    public class CreateOrderEndpoint : ServiceControllerBase
    {
        public CreateOrderEndpoint(ILogger<ServiceControllerBase> logger) : base(logger) { }
        [HttpPost]
        public async System.Threading.Tasks.Task<IResult> Post(string __tenant__, [FromBody] CreateOrder request, CancellationToken cancellationToken)
        {
            var validResult = await HttpContext.RequestServices.GetRequiredService<IValidator<CreateOrder>>().ValidateAsync(request, cancellationToken);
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