using BuildingBlocks.Web;
using FluentValidation;
using Microsoft.AspNetCore.Mvc;
namespace CRM.LabelAssignment.Features.CreatingLabelAssignment.V1
{
    [Route($"api/{{__tenant__}}/{Constants.ModuleName}/CreateLabelAssignment/v1")]
    [ApiController()]
    public class CreateLabelAssignmentEndpoint : ServiceControllerBase
    {
        public CreateLabelAssignmentEndpoint(ILogger<ServiceControllerBase> logger) : base(logger) { }

        [HttpPost]
        public async System.Threading.Tasks.Task<IResult> Post(string __tenant__, [FromBody] CreateLabelAssignment request, CancellationToken cancellationToken)
        {
            var validResult = await HttpContext.RequestServices.GetRequiredService<IValidator<CreateLabelAssignment>>().ValidateAsync(request, cancellationToken);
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