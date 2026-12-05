

    using BuildingBlocks.Web;
    using FluentValidation;
    using Microsoft.AspNetCore.Mvc;

    namespace CRM.SendEmail.Features.GettingAllSendEmail.V1
    {
        [Route($"api/{{__tenant__}}/{Constants.ModuleName}/SendEmails/v1/all")]
        [ApiController()]
        public class GetAllSendEmailEndpoint : ServiceControllerBase
        {
            public GetAllSendEmailEndpoint(ILogger<ServiceControllerBase> logger) : base(logger) { }

            [HttpPost]

            public async Task<IResult> Post(string __tenant__, [FromBody] GetAllSendEmail request, CancellationToken cancellationToken)
            {
                _logger.LogInformation("API REQ {Endpoint}, {tenant}", HttpContext.Request.Path, __tenant__);
                var validResult = await HttpContext.RequestServices.GetRequiredService<IValidator<GetAllSendEmail>>().ValidateAsync(request, cancellationToken);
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


    