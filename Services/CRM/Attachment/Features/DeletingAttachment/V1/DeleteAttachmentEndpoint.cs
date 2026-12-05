using BuildingBlocks.Web;
using Microsoft.AspNetCore.Mvc;
namespace CRM.Attachment.Features.DeletingAttachment.V1
{
    [Route($"api/{{__tenant__}}/{Constants.ModuleName}/DeleteAttachment/v1")]
    [ApiController]
    public class DeleteAttachmentEndpoint : ServiceControllerBase
    {
        public DeleteAttachmentEndpoint(ILogger<ServiceControllerBase> logger) : base(logger) { }

        [HttpPost]
        public async System.Threading.Tasks.Task<IResult> Post(string __tenant__, [FromBody] DeleteAttachment request, CancellationToken cancellationToken)
        {
            var result = await Mediator.Send(request, cancellationToken);
            return Results.Json(result);
        }
    }
}