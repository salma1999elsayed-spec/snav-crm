

    using BuildingBlocks.Web;
    using FluentValidation;
    using Microsoft.AspNetCore.Mvc;

    namespace CRM.Meeting.Features.CreatingMeeting.V1
    {
        [Route($"api/{{__tenant__}}/{Constants.ModuleName}/Meetings/v1")]
        [ApiController()]
        public class CreateMeetingEndpoint :ServiceControllerBase
        {
            public CreateMeetingEndpoint(ILogger<ServiceControllerBase> logger) : base(logger) 
            {

            }
            [HttpPost]
            public async Task<IResult> Post(string __tenant__, [FromBody] CreateMeeting request, CancellationToken cancellationToken)
            {
                var validResult = await HttpContext.RequestServices.GetRequiredService<IValidator<CreateMeeting>>().ValidateAsync(request, cancellationToken);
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


    