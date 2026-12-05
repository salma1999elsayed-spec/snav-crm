using BuildingBlocks.Web;
using Microsoft.AspNetCore.Mvc;
namespace CRM.Role.Features.DeletingRole.V1
{
    [Route($"api/{{__tenant__}}/{Constants.ModuleName}/DeleteRole/v1")]
    [ApiController]
    public class DeleteRoleEndpoint : ServiceControllerBase
    {
        public DeleteRoleEndpoint(ILogger<ServiceControllerBase> logger) : base(logger) { }
        [HttpPost]
        public async System.Threading.Tasks.Task<IResult> Post(string __tenant__, [FromBody] DeleteRole request, CancellationToken cancellationToken)
        {
            var result = await Mediator.Send(request, cancellationToken);
            return Results.Json(result);
        }
    }
}