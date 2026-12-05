// CRM/OpportunityContactRole/Features/CreatingOpportunityContactRole/V1/CreateOpportunityContactRoleEndpoint.cs
using BuildingBlocks.Web;
using FluentValidation;
using Microsoft.AspNetCore.Mvc;
namespace CRM.OpportunityContactRole.Features.CreatingOpportunityContactRole.V1
{
    [Route($"api/{{__tenant__}}/{Constants.ModuleName}/CreateOpportunityContactRole/v1")]
    [ApiController()]
    public class CreateOpportunityContactRoleEndpoint : ServiceControllerBase
    {
        public CreateOpportunityContactRoleEndpoint(ILogger<ServiceControllerBase> logger) : base(logger) { }
        [HttpPost]
        public async System.Threading.Tasks.Task<IResult> Post(string __tenant__, [FromBody] CreateOpportunityContactRole request, CancellationToken cancellationToken)
        {
            var validResult = await HttpContext.RequestServices.GetRequiredService<IValidator<CreateOpportunityContactRole>>().ValidateAsync(request, cancellationToken);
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