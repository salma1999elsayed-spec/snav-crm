

    using BuildingBlocks.Web;
    using FluentValidation;
    using Microsoft.AspNetCore.Mvc;

    namespace CRM.Department.Features.UpdatingDepartment.V1
    {
        [Route($"api/{{__tenant__}}/{Constants.ModuleName}/Departments/v1")]
        [ApiController()]
        public class UpdateDepartmentEndpoint : ServiceControllerBase
        {
            public UpdateDepartmentEndpoint(ILogger<ServiceControllerBase> logger) : base(logger) { }

            [HttpPut]
            public async Task<IResult> Put(string __tenant__, [FromBody] UpdateDepartment request, CancellationToken cancellationToken)
            {
                var validResult = await HttpContext.RequestServices.GetRequiredService<IValidator<UpdateDepartment>>().ValidateAsync(request, cancellationToken);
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


    