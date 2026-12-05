// CRM/Currency/Features/UpdatingCurrency/V1/UpdateCurrencyEndpoint.cs
using BuildingBlocks.Web;
using FluentValidation;
using Microsoft.AspNetCore.Mvc;
namespace CRM.Currency.Features.UpdatingCurrency.V1
{
    [Route($"api/{{__tenant__}}/{Constants.ModuleName}/UpdateCurrency/v1")]
    [ApiController]
    public class UpdateCurrencyEndpoint : ServiceControllerBase
    {
        public UpdateCurrencyEndpoint(ILogger<ServiceControllerBase> logger) : base(logger) { }
        [HttpPut]
        public async System.Threading.Tasks.Task<IResult> Post(string __tenant__, [FromBody] UpdateCurrency request, CancellationToken cancellationToken)
        {
            var validResult = await HttpContext.RequestServices.GetRequiredService<IValidator<UpdateCurrency>>().ValidateAsync(request, cancellationToken);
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