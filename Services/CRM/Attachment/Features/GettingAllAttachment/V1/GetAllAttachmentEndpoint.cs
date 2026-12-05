using BuildingBlocks.Web;
using Microsoft.AspNetCore.Mvc;
namespace CRM.Attachment.Features.GettingAllAttachment.V1
{
    [Route($"api/{{__tenant__}}/{Constants.ModuleName}/GetAllAttachment/v1")]
    [ApiController]
    public class GetAllAttachmentEndpoint : ServiceControllerBase
    {
        public GetAllAttachmentEndpoint(ILogger<ServiceControllerBase> logger) : base(logger) { }

        [HttpGet]
        public async System.Threading.Tasks.Task<IResult> Get(string __tenant__, [FromBody] GetAllAttachment request, CancellationToken cancellationToken)
        {
            var result = await Mediator.Send(request, cancellationToken);
            return Results.Json(result);
        }
    }
}