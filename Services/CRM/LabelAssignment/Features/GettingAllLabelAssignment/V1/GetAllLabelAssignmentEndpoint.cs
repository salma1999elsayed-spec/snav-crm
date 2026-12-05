using BuildingBlocks.Web;
using Microsoft.AspNetCore.Mvc;
namespace CRM.LabelAssignment.Features.GettingAllLabelAssignment.V1
{
    [Route($"api/{{__tenant__}}/{Constants.ModuleName}/GetAllLabelAssignment/v1")]
    [ApiController]
    public class GetAllLabelAssignmentEndpoint : ServiceControllerBase
    {
        public GetAllLabelAssignmentEndpoint(ILogger<ServiceControllerBase> logger) : base(logger) { }

        [HttpGet]
        public async System.Threading.Tasks.Task<IResult> Get(string __tenant__, [FromBody] GetAllLabelAssignment request, CancellationToken cancellationToken)
        {
            var result = await Mediator.Send(request, cancellationToken);
            return Results.Json(result);
        }
    }
}