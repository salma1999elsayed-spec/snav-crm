// CRM/Invoice/Features/GeneratingInvoice/V1/GenerateInvoiceEndpoint.cs
using BuildingBlocks.Web;
using FluentValidation;
using Microsoft.AspNetCore.Mvc;
namespace CRM.Invoice.Features.GeneratingInvoice.V1
{
    [Route($"api/{{__tenant__}}/{Constants.ModuleName}/GenerateInvoice/v1")]
    [ApiController]
    public class GenerateInvoiceEndpoint : ServiceControllerBase
    {
        public GenerateInvoiceEndpoint(ILogger<ServiceControllerBase> logger) : base(logger) { }
        [HttpPost]
        public async System.Threading.Tasks.Task<IResult> Post(string __tenant__, [FromBody] GenerateInvoice request, CancellationToken cancellationToken)
        {
            var validResult = await HttpContext.RequestServices.GetRequiredService<IValidator<GenerateInvoice>>().ValidateAsync(request, cancellationToken);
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
