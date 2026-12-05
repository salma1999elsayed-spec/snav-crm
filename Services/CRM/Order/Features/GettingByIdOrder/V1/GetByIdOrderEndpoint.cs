// CRM/Order/Features/GettingByIdOrder/V1/GetByIdOrderEndpoint.cs
using BuildingBlocks.Web;
using Microsoft.AspNetCore.Mvc;
namespace CRM.Order.Features.GettingByIdOrder.V1
{
    [Route($"api/{{__tenant__}}/{Constants.ModuleName}/GetByIdOrder/v1")]
    [ApiController]
    public class GetByIdOrderEndpoint : ServiceControllerBase
    {
        public GetByIdOrderEndpoint(ILogger<ServiceControllerBase> logger) : base(logger) { }
        [HttpPost]
        public async System.Threading.Tasks.Task<IResult> Post(string __tenant__, [FromBody] GetByIdOrder request, CancellationToken cancellationToken)
        {
            var result = await Mediator.Send(request, cancellationToken);
            return Results.Json(result);
        }
    }
}
