using BuildingBlocks.Web;
using FluentValidation;
using Microsoft.AspNetCore.Mvc;

namespace CRM.ActivityEmployeeAttendee.Features.CreatingActivityEmployeeAttendee.V1
{
    [Route($"api/{{__tenant__}}/{Constants.ModuleName}/CreateActivityEmployeeAttendee/v1")]
    [ApiController()]
    public class CreateActivityEmployeeAttendeeEndpoint : ServiceControllerBase
    {
        public CreateActivityEmployeeAttendeeEndpoint(ILogger<ServiceControllerBase> logger) : base(logger)
        {
        }
        [HttpPost]
        public async Task<IResult> Post(string __tenant__, [FromBody] CreateActivityEmployeeAttendee request, CancellationToken cancellationToken)
        {
            var validResult = await HttpContext.RequestServices.GetRequiredService<IValidator<CreateActivityEmployeeAttendee>>().ValidateAsync(request, cancellationToken);
            if (!validResult.IsValid)
            {
                _logger.LogWarning("ValidResult Faild {Endpoint}, {ValidResult}", HttpContext.Request.Path, validResult);
                validResult.AddToModelState(this.ModelState);
                return Results.BadRequest(new ValidationProblemDetails(this.ModelState));
            }
            var result = await Mediator.Send(request, cancellationToken);
            return Results.Json(result);
        }
    }
}
