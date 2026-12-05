// CRM/QuoteLineItem/Features/CreatingQuoteLineItem/V1/CreateQuoteLineItemEndpoint.cs
using BuildingBlocks.Web;
using FluentValidation;
using Microsoft.AspNetCore.Mvc;
namespace CRM.QuoteLineItem.Features.CreatingQuoteLineItem.V1
{
    [Route($"api/{{__tenant__}}/{Constants.ModuleName}/CreateQuoteLineItem/v1")]
    [ApiController()]
    public class CreateQuoteLineItemEndpoint : ServiceControllerBase
    {
        public CreateQuoteLineItemEndpoint(ILogger<ServiceControllerBase> logger) : base(logger) { }
        [HttpPost]
        public async System.Threading.Tasks.Task<IResult> Post(string __tenant__, [FromBody] CreateQuoteLineItem request, CancellationToken cancellationToken)
        {
            var validResult = await HttpContext.RequestServices.GetRequiredService<IValidator<CreateQuoteLineItem>>().ValidateAsync(request, cancellationToken);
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