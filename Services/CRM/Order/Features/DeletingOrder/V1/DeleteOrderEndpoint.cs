// CRM/Order/Features/DeletingOrder/V1/DeleteOrderEndpoint.cs
using BuildingBlocks.Web;
using Microsoft.AspNetCore.Mvc;
namespace CRM.Order.Features.DeletingOrder.V1
{
    [Route($"api/{{__tenant__}}/{Constants.ModuleName}/DeleteOrder/v1")]
    [ApiController]
    public class DeleteOrderEndpoint : ServiceControllerBase
    {
        public DeleteOrderEndpoint(ILogger<ServiceControllerBase> logger) : base(logger) { }
        [HttpPost]
        public async System.Threading.Tasks.Task<IResult> Post(string __tenant__, [FromBody] DeleteOrder request, CancellationToken cancellationToken)
        {
            var result = await Mediator.Send(request, cancellationToken);
            return Results.Json(result);
        }
    }
}