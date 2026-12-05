using BuildingBlocks.Web;
using Microsoft.AspNetCore.Mvc;
namespace CRM.Role.Features.GettingAllRole.V1
{
    [Route($"api/{{__tenant__}}/{Constants.ModuleName}/GetAllRole/v1")]
    [ApiController]
    public class GetAllRoleEndpoint : ServiceControllerBase
    {
        public GetAllRoleEndpoint(ILogger<ServiceControllerBase> logger) : base(logger) { }
        [HttpGet]
        public async System.Threading.Tasks.Task<IResult> Get(string __tenant__, [FromBody] GetAllRole request, CancellationToken cancellationToken)
        {
            var result = await Mediator.Send(request, cancellationToken);
            return Results.Json(result);
        }
    }
}