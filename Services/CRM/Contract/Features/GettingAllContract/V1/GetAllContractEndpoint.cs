// CRM/Contract/Features/GettingAllContract/V1/GetAllContractEndpoint.cs
using BuildingBlocks.Web;
using Microsoft.AspNetCore.Mvc;
namespace CRM.Contract.Features.GettingAllContract.V1
{
    [Route($"api/{{__tenant__}}/{Constants.ModuleName}/GetAllContract/v1")]
    [ApiController]
    public class GetAllContractEndpoint : ServiceControllerBase
    {
        public GetAllContractEndpoint(ILogger<ServiceControllerBase> logger) : base(logger) { }
        [HttpGet]
        public async System.Threading.Tasks.Task<IResult> Get(string __tenant__, [FromBody] GetAllContract request, CancellationToken cancellationToken)
        {
            var result = await Mediator.Send(request, cancellationToken);
            return Results.Json(result);
        }
    }
}