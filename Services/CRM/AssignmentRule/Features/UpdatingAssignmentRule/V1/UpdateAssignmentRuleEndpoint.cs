using BuildingBlocks.Web;
using FluentValidation;
using Microsoft.AspNetCore.Mvc;
namespace CRM.AssignmentRule.Features.UpdatingAssignmentRule.V1
{
    [Route($"api/{{__tenant__}}/{Constants.ModuleName}/UpdateAssignmentRule/v1")]
    [ApiController]
    public class UpdateAssignmentRuleEndpoint : ServiceControllerBase
    {
        public UpdateAssignmentRuleEndpoint(ILogger<ServiceControllerBase> logger) : base(logger) { }

        [HttpPut]
        public async System.Threading.Tasks.Task<IResult> Post(string __tenant__, [FromBody] UpdateAssignmentRule request, CancellationToken cancellationToken)
        {
            var validResult = await HttpContext.RequestServices.GetRequiredService<IValidator<UpdateAssignmentRule>>().ValidateAsync(request, cancellationToken);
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