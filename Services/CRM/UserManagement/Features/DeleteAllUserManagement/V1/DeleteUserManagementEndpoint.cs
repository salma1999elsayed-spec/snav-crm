

    using BuildingBlocks.Web;
    using FluentValidation;
    using Microsoft.AspNetCore.Mvc;

    namespace CRM.UserManagement.Features.DeletingAllUserManagement.V1
    {
        [Route($"api/{{__tenant__}}/{Constants.ModuleName}/UserManagements/v1/deleteall")]
        [ApiController]
        public class DeleteAllUserManagementEndpoint : ServiceControllerBase
        {
            public DeleteAllUserManagementEndpoint(ILogger<ServiceControllerBase> logger) : base(logger)
            {
            }

            [HttpDelete]
            public async Task<IResult> Post(string __tenant__, [FromBody] DeleteAllManagement request, CancellationToken cancellationToken)
            {
                var validResult = await HttpContext.RequestServices.GetRequiredService<IValidator<DeleteAllManagement>>().ValidateAsync(request, cancellationToken);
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


    