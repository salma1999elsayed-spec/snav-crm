// CRM/Currency/Features/ConvertingCurrency/V1/ConvertCurrencyEndpoint.cs
using BuildingBlocks.Web;
using Microsoft.AspNetCore.Mvc;
namespace CRM.Currency.Features.ConvertingCurrency.V1
{
    [Route($"api/{{__tenant__}}/{Constants.ModuleName}/ConvertCurrency/v1")]
    [ApiController]
    public class ConvertCurrencyEndpoint : ServiceControllerBase
    {
        public ConvertCurrencyEndpoint(ILogger<ServiceControllerBase> logger) : base(logger) { }
        [HttpGet]
        public async System.Threading.Tasks.Task<IResult> Get(string __tenant__, [FromBody] ConvertCurrency request, CancellationToken cancellationToken)
        {
            var result = await Mediator.Send(request, cancellationToken);
            return Results.Json(result);
        }
    }
}