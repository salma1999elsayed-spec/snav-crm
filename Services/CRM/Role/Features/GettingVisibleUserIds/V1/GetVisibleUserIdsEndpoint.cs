// CRM/Role/Features/GettingVisibleUserIds/V1/GetVisibleUserIdsEndpoint.cs
using BuildingBlocks.Web;
using Microsoft.AspNetCore.Mvc;
namespace CRM.Role.Features.GettingVisibleUserIds.V1
{
    [Route($"api/{{__tenant__}}/{Constants.ModuleName}/GetVisibleUserIds/v1")]
    [ApiController]
    public class GetVisibleUserIdsEndpoint : ServiceControllerBase
    {
        public GetVisibleUserIdsEndpoint(ILogger<ServiceControllerBase> logger) : base(logger) { }
        [HttpGet]
        public async System.Threading.Tasks.Task<IResult> Get(string __tenant__, [FromBody] GetVisibleUserIds request, CancellationToken cancellationToken)
        {
            var result = await Mediator.Send(request, cancellationToken);
            return Results.Json(result);
        }
    }
}