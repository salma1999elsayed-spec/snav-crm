// CRM/Quote/Features/UpdatingQuote/V1/UpdateQuoteEndpoint.cs
using BuildingBlocks.Web;
using FluentValidation;
using Microsoft.AspNetCore.Mvc;
namespace CRM.Quote.Features.UpdatingQuote.V1
{
    [Route($"api/{{__tenant__}}/{Constants.ModuleName}/UpdateQuote/v1")]
    [ApiController]
    public class UpdateQuoteEndpoint : ServiceControllerBase
    {
        public UpdateQuoteEndpoint(ILogger<ServiceControllerBase> logger) : base(logger) { }
        [HttpPut]
        public async System.Threading.Tasks.Task<IResult> Put(string __tenant__, [FromBody] UpdateQuote request, CancellationToken cancellationToken)
        {
            var validResult = await HttpContext.RequestServices.GetRequiredService<IValidator<UpdateQuote>>().ValidateAsync(request, cancellationToken);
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
