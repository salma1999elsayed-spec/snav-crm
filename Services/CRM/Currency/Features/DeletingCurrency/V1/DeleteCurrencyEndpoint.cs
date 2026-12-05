// CRM/Currency/Features/DeletingCurrency/V1/DeleteCurrencyEndpoint.cs
using BuildingBlocks.Web;
using FluentValidation;
using Microsoft.AspNetCore.Mvc;
namespace CRM.Currency.Features.DeletingCurrency.V1
{
    [Route($"api/{{__tenant__}}/{Constants.ModuleName}/DeleteCurrency/v1")]
    [ApiController]
    public class DeleteCurrencyEndpoint : ServiceControllerBase
    {
        public DeleteCurrencyEndpoint(ILogger<ServiceControllerBase> logger) : base(logger) { }
        [HttpDelete]
        public async System.Threading.Tasks.Task<IResult> Delete(string __tenant__, [FromBody] DeleteCurrency request, CancellationToken cancellationToken)
        {
            var validResult = await HttpContext.RequestServices.GetRequiredService<IValidator<DeleteCurrency>>().ValidateAsync(request, cancellationToken);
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
