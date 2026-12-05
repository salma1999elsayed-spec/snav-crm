// CRM/Case/Features/CreatingCase/V1/CreateCaseEndpoint.cs
using BuildingBlocks.Web;
using FluentValidation;
using Microsoft.AspNetCore.Mvc;
namespace CRM.Case.Features.CreatingCase.V1
{
    [Route($"api/{{__tenant__}}/{Constants.ModuleName}/CreateCase/v1")]
    [ApiController()]
    public class CreateCaseEndpoint : ServiceControllerBase
    {
        public CreateCaseEndpoint(ILogger<ServiceControllerBase> logger) : base(logger) { }

        [HttpPost]
        public async System.Threading.Tasks.Task<IResult> Post(string __tenant__, [FromBody] CreateCase request, CancellationToken cancellationToken)
        {
            var validResult = await HttpContext.RequestServices.GetRequiredService<IValidator<CreateCase>>().ValidateAsync(request, cancellationToken);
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