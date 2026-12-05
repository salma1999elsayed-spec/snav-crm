using BuildingBlocks.Web;
using FluentValidation;
using Microsoft.AspNetCore.Mvc;

namespace CRM.ActivityEmployeeAttendee.Features.UpdatingActivityEmployeeAttendee.V1
{
    [Route($"api/{{__tenant__}}/{Constants.ModuleName}/UpdateActivityEmployeeAttendee/v1")]
    [ApiController()]
    public class UpdateActivityEmployeeAttendeeEndpoint : ServiceControllerBase
    {
        public UpdateActivityEmployeeAttendeeEndpoint(ILogger<ServiceControllerBase> logger) : base(logger)
        {
        }
        [HttpPut]
        public async Task<IResult> Post(string __tenant__, [FromBody] UpdateActivityEmployeeAttendee request, CancellationToken cancellationToken)
        {
            var validResult = await HttpContext.RequestServices.GetRequiredService<IValidator<UpdateActivityEmployeeAttendee>>().ValidateAsync(request, cancellationToken);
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
