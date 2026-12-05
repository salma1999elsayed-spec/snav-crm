// CRM/Order/Features/GettingAllOrder/V1/GetAllOrderEndpoint.cs
using BuildingBlocks.Web;
using Microsoft.AspNetCore.Mvc;
namespace CRM.Order.Features.GettingAllOrder.V1
{
    [Route($"api/{{__tenant__}}/{Constants.ModuleName}/GetAllOrder/v1")]
    [ApiController]
    public class GetAllOrderEndpoint : ServiceControllerBase
    {
        public GetAllOrderEndpoint(ILogger<ServiceControllerBase> logger) : base(logger) { }
        [HttpGet]
        public async System.Threading.Tasks.Task<IResult> Get(string __tenant__, [FromBody] GetAllOrder request, CancellationToken cancellationToken)
        {
            var result = await Mediator.Send(request, cancellationToken);
            return Results.Json(result);
        }
    }
}