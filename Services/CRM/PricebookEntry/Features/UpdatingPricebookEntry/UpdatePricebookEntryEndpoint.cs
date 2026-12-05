using BuildingBlocks.Web;
using FluentValidation;
using Microsoft.AspNetCore.Mvc;
namespace CRM.PricebookEntry.Features.UpdatingPricebookEntry.V1
{
    [Route($"api/{{__tenant__}}/{Constants.ModuleName}/UpdatePricebookEntry/v1")]
    [ApiController]
    public class UpdatePricebookEntryEndpoint : ServiceControllerBase
    {
        public UpdatePricebookEntryEndpoint(ILogger<ServiceControllerBase> logger) : base(logger) { }

        [HttpPut]
        public async Task<IResult> Post(string __tenant__, [FromBody] UpdatePricebookEntry request, CancellationToken cancellationToken)
        {
            var validResult = await HttpContext.RequestServices.GetRequiredService<IValidator<UpdatePricebookEntry>>().ValidateAsync(request, cancellationToken);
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