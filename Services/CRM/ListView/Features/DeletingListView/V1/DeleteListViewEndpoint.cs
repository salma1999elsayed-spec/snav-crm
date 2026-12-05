using BuildingBlocks.Web;
using Microsoft.AspNetCore.Mvc;
namespace CRM.ListView.Features.DeletingListView.V1
{
    [Route($"api/{{__tenant__}}/{Constants.ModuleName}/DeleteListView/v1")]
    [ApiController]
    public class DeleteListViewEndpoint : ServiceControllerBase
    {
        public DeleteListViewEndpoint(ILogger<ServiceControllerBase> logger) : base(logger) { }

        [HttpPost]
        public async System.Threading.Tasks.Task<IResult> Post(string __tenant__, [FromBody] DeleteListView request, CancellationToken cancellationToken)
        {
            var result = await Mediator.Send(request, cancellationToken);
            return Results.Json(result);
        }

        /// <summary>The web client's call: DELETE ListViews/v1/{id}.</summary>
        [HttpDelete($"~/api/{{__tenant__}}/{Constants.ModuleName}/ListViews/v1/{{id:guid}}")]
        public System.Threading.Tasks.Task<IResult> Delete(string __tenant__, Guid id, CancellationToken cancellationToken)
            => Post(__tenant__, new DeleteListView(id), cancellationToken);
    }
}