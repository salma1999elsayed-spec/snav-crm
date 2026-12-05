// CRM/EmailMessage/Features/GettingAllEmailMessage/V1/GetAllEmailMessageEndpoint.cs
using BuildingBlocks.Web;
using Microsoft.AspNetCore.Mvc;
namespace CRM.EmailMessage.Features.GettingAllEmailMessage.V1
{
    [Route($"api/{{__tenant__}}/{Constants.ModuleName}/GetAllEmailMessage/v1")]
    [ApiController]
    public class GetAllEmailMessageEndpoint : ServiceControllerBase
    {
        public GetAllEmailMessageEndpoint(ILogger<ServiceControllerBase> logger) : base(logger) { }

        [HttpPost]
        public async System.Threading.Tasks.Task<IResult> Get(string __tenant__, [FromBody] GetAllEmailMessage request, CancellationToken cancellationToken)
        {
            var result = await Mediator.Send(request, cancellationToken);
            return Results.Json(result);
        }
    }
}