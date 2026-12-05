

    using BuildingBlocks.Web;
    using FluentValidation;
    using Microsoft.AspNetCore.Mvc;

    namespace CRM.UserManagement.Features.GettingAllUserManagement.V1
    {
        [Route($"api/{{__tenant__}}/{Constants.ModuleName}/UserManagements/v1/all")]
        [ApiController()]
        public class GetAllUserManagementEndpoint : ServiceControllerBase
        {
            public GetAllUserManagementEndpoint(ILogger<ServiceControllerBase> logger) : base(logger) { }

            [HttpPost]

            public async Task<IResult> Post(string __tenant__, [FromBody] GetAllUserManagement request, CancellationToken cancellationToken)
            {
                _logger.LogInformation("API REQ {Endpoint}, {tenant}", HttpContext.Request.Path, __tenant__);
                var validResult = await HttpContext.RequestServices.GetRequiredService<IValidator<GetAllUserManagement>>().ValidateAsync(request, cancellationToken);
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


    