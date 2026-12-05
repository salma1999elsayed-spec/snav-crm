

    using BuildingBlocks.Web;
    using FluentValidation;
    using Microsoft.AspNetCore.Mvc;

    namespace CRM.UserManagement.Features.UpdatingUserManagement.V1
    {
        [Route($"api/{{__tenant__}}/{Constants.ModuleName}/UserManagements/v1")]
        [ApiController()]
        public class UpdateUserManagementEndpoint : ServiceControllerBase
        {
            public UpdateUserManagementEndpoint(ILogger<ServiceControllerBase> logger) : base(logger) { }

            [HttpPost]
            [HttpPut]
            public async Task<IResult> Post(string __tenant__, [FromBody] UpdateUserManagement request, CancellationToken cancellationToken)
            {
                var validResult = await HttpContext.RequestServices.GetRequiredService<IValidator<UpdateUserManagement>>().ValidateAsync(request, cancellationToken);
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


    