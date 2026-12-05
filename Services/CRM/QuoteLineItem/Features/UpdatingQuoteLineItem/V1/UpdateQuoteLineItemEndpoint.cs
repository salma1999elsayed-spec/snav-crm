// CRM/QuoteLineItem/Features/UpdatingQuoteLineItem/V1/UpdateQuoteLineItemEndpoint.cs
using BuildingBlocks.Web;
using FluentValidation;
using Microsoft.AspNetCore.Mvc;
namespace CRM.QuoteLineItem.Features.UpdatingQuoteLineItem.V1
{
    [Route($"api/{{__tenant__}}/{Constants.ModuleName}/UpdateQuoteLineItem/v1")]
    [ApiController]
    public class UpdateQuoteLineItemEndpoint : ServiceControllerBase
    {
        public UpdateQuoteLineItemEndpoint(ILogger<ServiceControllerBase> logger) : base(logger) { }
        [HttpPut]
        public async System.Threading.Tasks.Task<IResult> Put(string __tenant__, [FromBody] UpdateQuoteLineItem request, CancellationToken cancellationToken)
        {
            var validResult = await HttpContext.RequestServices.GetRequiredService<IValidator<UpdateQuoteLineItem>>().ValidateAsync(request, cancellationToken);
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
