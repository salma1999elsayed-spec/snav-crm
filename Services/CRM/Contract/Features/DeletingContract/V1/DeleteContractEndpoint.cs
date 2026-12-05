// CRM/Contract/Features/DeletingContract/V1/DeleteContractEndpoint.cs
using BuildingBlocks.Web;
using Microsoft.AspNetCore.Mvc;
namespace CRM.Contract.Features.DeletingContract.V1
{
    [Route($"api/{{__tenant__}}/{Constants.ModuleName}/DeleteContract/v1")]
    [ApiController]
    public class DeleteContractEndpoint : ServiceControllerBase
    {
        public DeleteContractEndpoint(ILogger<ServiceControllerBase> logger) : base(logger) { }
        [HttpPost]
        public async System.Threading.Tasks.Task<IResult> Post(string __tenant__, [FromBody] DeleteContract request, CancellationToken cancellationToken)
        {
            var result = await Mediator.Send(request, cancellationToken);
            return Results.Json(result);
        }
    }
}