

    using BuildingBlocks.Web;
    using FluentValidation;
    using Microsoft.AspNetCore.Mvc;

    namespace CRM.Meeting.Features.DeletingMeeting.V1
    {
        [Route($"api/{{__tenant__}}/{Constants.ModuleName}/Meetings/v1/{{id}}")]
        [ApiController]
        public class DeleteMeetingEndpoint : ServiceControllerBase
        {
            public DeleteMeetingEndpoint(ILogger<DeleteMeetingEndpoint> logger) : base(logger)
            {
            }

            //TODO delete operation should not be done if there was any operation related to this type
            [HttpDelete]
            public async Task<IResult> Delete(string __tenant__, [FromRoute] Guid id, CancellationToken cancellationToken)
            {
                var request = new DeleteMeeting(id);
                var validResult = await HttpContext.RequestServices.GetRequiredService<IValidator<DeleteMeeting>>().ValidateAsync(request, cancellationToken);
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


    