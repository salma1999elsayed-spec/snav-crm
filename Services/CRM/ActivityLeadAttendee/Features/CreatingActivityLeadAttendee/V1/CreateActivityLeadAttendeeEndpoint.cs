using BuildingBlocks.Web;
using FluentValidation;
using Microsoft.AspNetCore.Mvc;
namespace CRM.ActivityLeadAttendee.Features.CreatingActivityLeadAttendee.V1
{
    [Route($"api/{{__tenant__}}/{Constants.ModuleName}/CreateActivityLeadAttendee/v1")]
    [ApiController()]
    public class CreateActivityLeadAttendeeEndpoint : ServiceControllerBase
    {
        public CreateActivityLeadAttendeeEndpoint(ILogger<ServiceControllerBase> logger) : base(logger) { }

        [HttpPost]
        public async System.Threading.Tasks.Task<IResult> Post(string __tenant__, [FromBody] CreateActivityLeadAttendee request, CancellationToken cancellationToken)
        {
            var validResult = await HttpContext.RequestServices.GetRequiredService<IValidator<CreateActivityLeadAttendee>>().ValidateAsync(request, cancellationToken);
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