// CRM/Currency/Features/GettingByIdCurrency/V1/GetByIdCurrencyEndpoint.cs
using BuildingBlocks.Web;
using FluentValidation;
using Microsoft.AspNetCore.Mvc;
namespace CRM.Currency.Features.GettingByIdCurrency.V1
{
    [Route($"api/{{__tenant__}}/{Constants.ModuleName}/GetByIdCurrency/v1")]
    [ApiController]
    public class GetByIdCurrencyEndpoint : ServiceControllerBase
    {
        public GetByIdCurrencyEndpoint(ILogger<ServiceControllerBase> logger) : base(logger) { }
        [HttpPost]
        public async System.Threading.Tasks.Task<IResult> Post(string __tenant__, [FromBody] GetByIdCurrency request, CancellationToken cancellationToken)
        {
            var validResult = await HttpContext.RequestServices.GetRequiredService<IValidator<GetByIdCurrency>>().ValidateAsync(request, cancellationToken);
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
