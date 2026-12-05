

    using BuildingBlocks.Web;
    using FluentValidation;
    using MediatR;
    using Microsoft.AspNetCore.Mvc;

    namespace CRM.UserManagement.Features.GettingPageUserManagement.V1
    {
        [Route($"api/{{__tenant__}}/{Constants.ModuleName}/UserManagements/v1/page")]
        [ApiController]
        public class GetPageUserManagementEndpoint : ServiceControllerBase
        {
            public GetPageUserManagementEndpoint(ILogger<GetPageUserManagementEndpoint> logger) : base(logger)
            {
            }

            [HttpPost]
            public async Task<IResult> Post(string __tenant__, [FromBody] GetPageUserManagement request, CancellationToken cancellationToken)
            {
                _logger.LogInformation("API REQ {Endpoint}, {tenant}", HttpContext.Request.Path, __tenant__);
                var validResult = await HttpContext.RequestServices.GetRequiredService<IValidator<GetPageUserManagement>>().ValidateAsync(request, cancellationToken);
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


    