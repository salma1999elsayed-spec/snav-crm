using BuildingBlocks.Web;
using Microsoft.AspNetCore.Mvc;
namespace CRM.ListView.Features.GettingAllListView.V1
{
    [Route($"api/{{__tenant__}}/{Constants.ModuleName}/GetAllListView/v1")]
    [Route($"api/{{__tenant__}}/{Constants.ModuleName}/ListViews/v1/GetAll")]
    [Route($"api/{{__tenant__}}/{Constants.ModuleName}/ListViews/v1/all")]
    [ApiController]
    public class GetAllListViewEndpoint : ServiceControllerBase
    {
        public GetAllListViewEndpoint(ILogger<ServiceControllerBase> logger) : base(logger) { }

        [HttpGet]
        public async System.Threading.Tasks.Task<IResult> Get(string __tenant__, [FromBody] GetAllListView request, CancellationToken cancellationToken)
        {
            var result = await Mediator.Send(request, cancellationToken);
            return Results.Json(result);
        }

        /// <summary>The web client's call: POST ListViews/v1/GetAll (or /all) with { entityType }.</summary>
        [HttpPost]
        public System.Threading.Tasks.Task<IResult> Post(string __tenant__, [FromBody] GetAllListView request, CancellationToken cancellationToken)
            => Get(__tenant__, request, cancellationToken);
    }
}