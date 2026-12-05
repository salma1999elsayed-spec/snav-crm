using BuildingBlocks.Web;
using FluentValidation;
using Microsoft.AspNetCore.Mvc;
namespace CRM.ListView.Features.UpdatingListView.V1
{
    [Route($"api/{{__tenant__}}/{Constants.ModuleName}/UpdateListView/v1")]
    [Route($"api/{{__tenant__}}/{Constants.ModuleName}/ListViews/v1")]
    [ApiController]
    public class UpdateListViewEndpoint : ServiceControllerBase
    {
        public UpdateListViewEndpoint(ILogger<ServiceControllerBase> logger) : base(logger) { }

        [HttpPut]
        public async System.Threading.Tasks.Task<IResult> Post(string __tenant__, [FromBody] UpdateListView request, CancellationToken cancellationToken)
        {
            var validResult = await HttpContext.RequestServices.GetRequiredService<IValidator<UpdateListView>>().ValidateAsync(request, cancellationToken);
            if (!validResult.IsValid)
            {
                validResult.AddToModelState(this.ModelState);
                return Results.BadRequest(new ValidationProblemDetails(this.ModelState));
            }
            var result = await Mediator.Send(request, cancellationToken);
            return Results.Json(result);
        }
    }
}