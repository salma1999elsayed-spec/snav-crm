// CRM/Case/Features/DeletingCase/V1/DeleteCaseEndpoint.cs
using BuildingBlocks.Web;
using Microsoft.AspNetCore.Mvc;
namespace CRM.Case.Features.DeletingCase.V1
{
    [Route($"api/{{__tenant__}}/{Constants.ModuleName}/DeleteCase/v1")]
    [ApiController]
    public class DeleteCaseEndpoint : ServiceControllerBase
    {
        public DeleteCaseEndpoint(ILogger<ServiceControllerBase> logger) : base(logger) { }

        [HttpPost]
        public async System.Threading.Tasks.Task<IResult> Post(string __tenant__, [FromBody] DeleteCase request, CancellationToken cancellationToken)
        {
            var result = await Mediator.Send(request, cancellationToken);
            return Results.Json(result);
        }
    }
}