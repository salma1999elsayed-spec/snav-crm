// CRM/CaseEscalation/Features/CreatingCaseEscalation/V1/CreateCaseEscalationEndpoint.cs
using BuildingBlocks.Web;
using FluentValidation;
using Microsoft.AspNetCore.Mvc;
namespace CRM.CaseEscalation.Features.CreatingCaseEscalation.V1
{
    [Route($"api/{{__tenant__}}/{Constants.ModuleName}/CreateCaseEscalation/v1")]
    [ApiController()]
    public class CreateCaseEscalationEndpoint : ServiceControllerBase
    {
        public CreateCaseEscalationEndpoint(ILogger<ServiceControllerBase> logger) : base(logger) { }
        [HttpPost]
        public async System.Threading.Tasks.Task<IResult> Post(string __tenant__, [FromBody] CreateCaseEscalation request, CancellationToken cancellationToken)
        {
            var validResult = await HttpContext.RequestServices.GetRequiredService<IValidator<CreateCaseEscalation>>().ValidateAsync(request, cancellationToken);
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