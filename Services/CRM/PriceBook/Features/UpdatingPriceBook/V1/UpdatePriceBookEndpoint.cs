using BuildingBlocks.Web;
using FluentValidation;
using Microsoft.AspNetCore.Mvc;
namespace CRM.PriceBook.Features.UpdatingPriceBook.V1
{
    [Route($"api/{{__tenant__}}/{Constants.ModuleName}/UpdatePriceBook/v1")]
    [ApiController]
    public class UpdatePriceBookEndpoint : ServiceControllerBase
    {
        public UpdatePriceBookEndpoint(ILogger<ServiceControllerBase> logger) : base(logger) { }

        [HttpPut]
        public async Task<IResult> Post(string __tenant__, [FromBody] UpdatePriceBook request, CancellationToken cancellationToken)
        {
            var validResult = await HttpContext.RequestServices.GetRequiredService<IValidator<UpdatePriceBook>>().ValidateAsync(request, cancellationToken);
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