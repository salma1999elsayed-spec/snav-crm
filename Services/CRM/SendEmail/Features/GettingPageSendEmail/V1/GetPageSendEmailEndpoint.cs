

    using BuildingBlocks.Web;
    using FluentValidation;
    using MediatR;
    using Microsoft.AspNetCore.Mvc;

    namespace CRM.SendEmail.Features.GettingPageSendEmail.V1
    {
        [Route($"api/{{__tenant__}}/{Constants.ModuleName}/SendEmails/v1/page")]
        [ApiController]
        public class GetPageSendEmailEndpoint : ServiceControllerBase
        {
            public GetPageSendEmailEndpoint(ILogger<GetPageSendEmailEndpoint> logger) : base(logger)
            {
            }
            [HttpPost]
            public async Task<IResult> Post(string __tenant__, [FromBody] GetPageSendEmail request, CancellationToken cancellationToken)
            {
                _logger.LogInformation("API REQ {Endpoint}, {tenant}", HttpContext.Request.Path, __tenant__);
                var validResult = await HttpContext.RequestServices.GetRequiredService<IValidator<GetPageSendEmail>>().ValidateAsync(request, cancellationToken);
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


    