using BuildingBlocks.Web;
using FluentValidation;
using Microsoft.AspNetCore.Mvc;

namespace CRM.Mail.Features.UpdatingMail.V1
{
    [Route($"api/{{__tenant__}}/{Constants.ModuleName}/Mails/v1/accept")]
    [ApiController()]
    public class AcceptMailEndpoint : ServiceControllerBase
    {
        public AcceptMailEndpoint(ILogger<ServiceControllerBase> logger) : base(logger)
        {
        }
        [HttpPut]
        // The standard REST route the client calls (Mails/v1/AcceptMail); the verb-named route above stays.
        [HttpPost($"~/api/{{__tenant__}}/{Constants.ModuleName}/Mails/v1/AcceptMail")]
        public async Task<IResult> Post(string __tenant__, [FromBody] AcceptMail request, CancellationToken cancellationToken)
        {
            var validResult = await HttpContext.RequestServices.GetRequiredService<IValidator<AcceptMail>>().ValidateAsync(request, cancellationToken);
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
