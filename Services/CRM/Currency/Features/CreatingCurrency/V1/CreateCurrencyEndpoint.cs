// CRM/Currency/Features/CreatingCurrency/V1/CreateCurrencyEndpoint.cs
using BuildingBlocks.Web;
using FluentValidation;
using Microsoft.AspNetCore.Mvc;
namespace CRM.Currency.Features.CreatingCurrency.V1
{
    [Route($"api/{{__tenant__}}/{Constants.ModuleName}/CreateCurrency/v1")]
    [ApiController()]
    public class CreateCurrencyEndpoint : ServiceControllerBase
    {
        public CreateCurrencyEndpoint(ILogger<ServiceControllerBase> logger) : base(logger) { }
        [HttpPost]
        public async System.Threading.Tasks.Task<IResult> Post(string __tenant__, [FromBody] CreateCurrency request, CancellationToken cancellationToken)
        {
            var validResult = await HttpContext.RequestServices.GetRequiredService<IValidator<CreateCurrency>>().ValidateAsync(request, cancellationToken);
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