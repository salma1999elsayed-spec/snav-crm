// CRM/Currency/Features/GettingAllCurrency/V1/GetAllCurrencyEndpoint.cs
using BuildingBlocks.Web;
using Microsoft.AspNetCore.Mvc;
namespace CRM.Currency.Features.GettingAllCurrency.V1
{
    [Route($"api/{{__tenant__}}/{Constants.ModuleName}/GetAllCurrency/v1")]
    [ApiController]
    public class GetAllCurrencyEndpoint : ServiceControllerBase
    {
        public GetAllCurrencyEndpoint(ILogger<ServiceControllerBase> logger) : base(logger) { }
        
        [HttpPost]
        // The standard REST route the client calls (Currencies/v1/all); the verb-named route above stays.
        [HttpPost($"~/api/{{__tenant__}}/{Constants.ModuleName}/Currencies/v1/all")]
        public async System.Threading.Tasks.Task<IResult> Get(string __tenant__, [FromBody] GetAllCurrency request, CancellationToken cancellationToken)
        {
            var result = await Mediator.Send(request, cancellationToken);
            return Results.Json(result);
        }
    }
}