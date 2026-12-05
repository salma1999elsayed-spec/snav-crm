using BuildingBlocks.Web;
using FluentValidation;
using Microsoft.AspNetCore.Mvc;
namespace CRM.PricebookEntry.Features.CreatingPricebookEntry.V1
{
    [Route($"api/{{__tenant__}}/{Constants.ModuleName}/CreatePricebookEntry/v1")]
    [ApiController()]
    public class CreatePricebookEntryEndpoint : ServiceControllerBase
    {
        public CreatePricebookEntryEndpoint(ILogger<ServiceControllerBase> logger) : base(logger) { }

        [HttpPost]
        public async Task<IResult> Post(string __tenant__, [FromBody] CreatePricebookEntry request, CancellationToken cancellationToken)
        {
            var validResult = await HttpContext.RequestServices.GetRequiredService<IValidator<CreatePricebookEntry>>().ValidateAsync(request, cancellationToken);
            if (!validResult.IsValid)
            {
                _logger.LogWarning("ValidResult Faild {Endpoint}, {ValidResult}", HttpContext.Request.Path, validResult);
                validResult.AddToModelState(this.ModelState);
                return Results.BadRequest(new ValidationProblemDetails(this.ModelState));
            }
            var result = await Mediator.Send(request, cancellationToken);
            return Results.Json(result);
        }
    }
}