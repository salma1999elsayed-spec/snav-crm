

    using BuildingBlocks.Web;
    using FluentValidation;
    using Microsoft.AspNetCore.Mvc;

    namespace CRM.Department.Features.GettingByIdDepartment.V1
    {
        [Route($"api/{{__tenant__}}/{Constants.ModuleName}/Departments/v1/{{id}}")]
        [ApiController]
        public class GetByIdDepartmentEndpoint : ServiceControllerBase
        {
            public GetByIdDepartmentEndpoint(ILogger<ServiceControllerBase> logger) : base(logger) { }

            [HttpGet]
            public async Task<IResult> Get(string __tenant__, [FromRoute] Guid id, CancellationToken cancellationToken)
            {
                var request = new GetByIdDepartment(id);
                _logger.LogInformation("API REQ {Endpoint}, {tenant}", HttpContext.Request.Path, __tenant__);
                var validResult = await HttpContext.RequestServices.GetRequiredService<IValidator<GetByIdDepartment>>().ValidateAsync(request, cancellationToken);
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


    