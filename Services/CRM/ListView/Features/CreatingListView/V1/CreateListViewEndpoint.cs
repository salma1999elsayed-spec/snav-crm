using BuildingBlocks.Web;
using FluentValidation;
using Microsoft.AspNetCore.Mvc;
namespace CRM.ListView.Features.CreatingListView.V1
{
    [Route($"api/{{__tenant__}}/{Constants.ModuleName}/CreateListView/v1")]
    [Route($"api/{{__tenant__}}/{Constants.ModuleName}/ListViews/v1")]
    [ApiController()]
    public class CreateListViewEndpoint : ServiceControllerBase
    {
        public CreateListViewEndpoint(ILogger<ServiceControllerBase> logger) : base(logger) { }

        [HttpPost]
        public async System.Threading.Tasks.Task<IResult> Post(string __tenant__, [FromBody] CreateListView request, CancellationToken cancellationToken)
        {
            var validResult = await HttpContext.RequestServices.GetRequiredService<IValidator<CreateListView>>().ValidateAsync(request, cancellationToken);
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