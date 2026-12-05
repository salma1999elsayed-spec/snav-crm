// CRM/OrderLineItem/Features/GettingAllOrderLineItem/V1/GetAllOrderLineItemEndpoint.cs
using BuildingBlocks.Web;
using Microsoft.AspNetCore.Mvc;
namespace CRM.OrderLineItem.Features.GettingAllOrderLineItem.V1
{
    [Route($"api/{{__tenant__}}/{Constants.ModuleName}/GetAllOrderLineItem/v1")]
    [ApiController]
    public class GetAllOrderLineItemEndpoint : ServiceControllerBase
    {
        public GetAllOrderLineItemEndpoint(ILogger<ServiceControllerBase> logger) : base(logger) { }
        [HttpGet]
        public async System.Threading.Tasks.Task<IResult> Get(string __tenant__, [FromBody] GetAllOrderLineItem request, CancellationToken cancellationToken)
        {
            var result = await Mediator.Send(request, cancellationToken);
            return Results.Json(result);
        }
    }
}