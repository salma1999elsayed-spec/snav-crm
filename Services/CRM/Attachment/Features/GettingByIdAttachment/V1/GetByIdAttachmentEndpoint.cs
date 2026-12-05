using BuildingBlocks.Web;
using Microsoft.AspNetCore.Mvc;
namespace CRM.Attachment.Features.GettingByIdAttachment.V1
{
    [Route($"api/{{__tenant__}}/{Constants.ModuleName}/GetByIdAttachment/v1")]
    [ApiController]
    public class GetByIdAttachmentEndpoint : ServiceControllerBase
    {
        public GetByIdAttachmentEndpoint(ILogger<ServiceControllerBase> logger) : base(logger) { }

        [HttpPost]
        public async System.Threading.Tasks.Task<IResult> Post(string __tenant__, [FromBody] GetByIdAttachment request, CancellationToken cancellationToken)
        {
            var result = await Mediator.Send(request, cancellationToken);
            return Results.Json(result);
        }
    }
}