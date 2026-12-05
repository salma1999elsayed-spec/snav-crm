// CRM/Currency/Features/GettingPageCurrency/V1/GetPageCurrencyEndpoint.cs
using BuildingBlocks.Web;
using FluentValidation;
using Microsoft.AspNetCore.Mvc;
namespace CRM.Currency.Features.GettingPageCurrency.V1
{
    [Route($"api/{{__tenant__}}/{Constants.ModuleName}/GetPageCurrency/v1")]
    [ApiController]
    public class GetPageCurrencyEndpoint : ServiceControllerBase
    {
        public GetPageCurrencyEndpoint(ILogger<ServiceControllerBase> logger) : base(logger) { }
        [HttpPost]
        public async System.Threading.Tasks.Task<IResult> Post(string __tenant__, [FromBody] GetPageCurrency request, CancellationToken cancellationToken)
        {
            var validResult = await HttpContext.RequestServices.GetRequiredService<IValidator<GetPageCurrency>>().ValidateAsync(request, cancellationToken);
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
