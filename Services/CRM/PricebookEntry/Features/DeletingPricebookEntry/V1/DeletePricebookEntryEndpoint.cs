// CRM/PricebookEntry/Features/DeletingPricebookEntry/V1/DeletePricebookEntryEndpoint.cs
using BuildingBlocks.Web;
using Microsoft.AspNetCore.Mvc;
namespace CRM.PricebookEntry.Features.DeletingPricebookEntry.V1
{
    [Route($"api/{{__tenant__}}/{Constants.ModuleName}/DeletePricebookEntry/v1")]
    [ApiController]
    public class DeletePricebookEntryEndpoint : ServiceControllerBase
    {
        public DeletePricebookEntryEndpoint(ILogger<ServiceControllerBase> logger) : base(logger) { }
        [HttpPost]
        public async System.Threading.Tasks.Task<IResult> Post(string __tenant__, [FromBody] DeletePricebookEntry request, CancellationToken cancellationToken)
        {
            var result = await Mediator.Send(request, cancellationToken);
            return Results.Json(result);
        }
    }
}
