

    using BuildingBlocks.Web;
    using FluentValidation;
    using Microsoft.AspNetCore.Mvc;

    namespace CRM.Department.Features.DeletingDepartment.V1
    {
        [Route($"api/{{__tenant__}}/{Constants.ModuleName}/Departments/v1/{{id}}")]
        [ApiController]
        public class DeleteDepartmentEndpoint : ServiceControllerBase
        {
            public DeleteDepartmentEndpoint(ILogger<DeleteDepartmentEndpoint> logger) : base(logger)
            {
            }

            //TODO delete operation should not be done if there was any operation related to this type
            [HttpDelete]
            public async Task<IResult> Delete(string __tenant__, [FromRoute] Guid id, CancellationToken cancellationToken)
            {
                var request = new DeleteDepartment(id);
                var validResult = await HttpContext.RequestServices.GetRequiredService<IValidator<DeleteDepartment>>().ValidateAsync(request, cancellationToken);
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


    