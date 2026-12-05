using BuildingBlocks.Web;
using Microsoft.AspNetCore.Mvc;
namespace CRM.LabelAssignment.Features.DeletingLabelAssignment.V1
{
    [Route($"api/{{__tenant__}}/{Constants.ModuleName}/DeleteLabelAssignment/v1")]
    [ApiController]
    public class DeleteLabelAssignmentEndpoint : ServiceControllerBase
    {
        public DeleteLabelAssignmentEndpoint(ILogger<ServiceControllerBase> logger) : base(logger) { }

        [HttpPost]
        public async System.Threading.Tasks.Task<IResult> Post(string __tenant__, [FromBody] DeleteLabelAssignment request, CancellationToken cancellationToken)
        {
            var result = await Mediator.Send(request, cancellationToken);
            return Results.Json(result);
        }
    }
}