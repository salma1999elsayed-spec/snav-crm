// CRM/OrderLineItem/Features/DeletingOrderLineItem/V1/DeleteOrderLineItemEndpoint.cs
using BuildingBlocks.Web;
using Microsoft.AspNetCore.Mvc;
namespace CRM.OrderLineItem.Features.DeletingOrderLineItem.V1
{
    [Route($"api/{{__tenant__}}/{Constants.ModuleName}/DeleteOrderLineItem/v1")]
    [ApiController]
    public class DeleteOrderLineItemEndpoint : ServiceControllerBase
    {
        public DeleteOrderLineItemEndpoint(ILogger<ServiceControllerBase> logger) : base(logger) { }
        [HttpPost]
        public async System.Threading.Tasks.Task<IResult> Post(string __tenant__, [FromBody] DeleteOrderLineItem request, CancellationToken cancellationToken)
        {
            var result = await Mediator.Send(request, cancellationToken);
            return Results.Json(result);
        }
    }
}
