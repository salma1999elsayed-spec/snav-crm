using BuildingBlocks.Web;
using FluentValidation;
using Microsoft.AspNetCore.Mvc;
namespace CRM.AssignmentRule.Features.CreatingAssignmentRule.V1
{
    [Route($"api/{{__tenant__}}/{Constants.ModuleName}/CreateAssignmentRule/v1")]
    [ApiController()]
    public class CreateAssignmentRuleEndpoint : ServiceControllerBase
    {
        public CreateAssignmentRuleEndpoint(ILogger<ServiceControllerBase> logger) : base(logger) { }

        [HttpPost]
        public async System.Threading.Tasks.Task<IResult> Post(string __tenant__, [FromBody] CreateAssignmentRule request, CancellationToken cancellationToken)
        {
            var validResult = await HttpContext.RequestServices.GetRequiredService<IValidator<CreateAssignmentRule>>().ValidateAsync(request, cancellationToken);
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