
using BuildingBlocks.Web;
using FluentValidation;
using Microsoft.AspNetCore.Mvc;

namespace CRM.Dashboard.Features.GettingDashboard.V1
{
    [Route($"api/{{__tenant__}}/{Constants.ModuleName}/Dashboards/v1")]
    [Route($"api/{{__tenant__}}/{Constants.ModuleName}/Dashboard/v1")]
    [Route($"api/{{__tenant__}}/{Constants.ModuleName}/Dashboard/v1/all")]
    [Route($"api/{{__tenant__}}/{Constants.ModuleName}/Dashboard/v1/GetDashboard")]
    [ApiController]
    public class GetTheDashboardEndpoint : ServiceControllerBase
    {
        public GetTheDashboardEndpoint(ILogger<ServiceControllerBase> logger) : base(logger) { }

        [HttpGet]
        public async Task<IResult> Get(string __tenant__, [FromQuery] DateTime? startDate, [FromQuery] DateTime? endDate, [FromQuery] int? limit, CancellationToken cancellationToken)
        {
            _logger.LogInformation("API GET REQ {Endpoint}, {tenant}", HttpContext.Request.Path, __tenant__);
            var request = new GetTheDashboard(startDate ?? default, endDate ?? default, limit ?? 5);
            var result = await Mediator.Send(request, cancellationToken);
            return Results.Json(result);
        }

        [HttpPost]
        public async Task<IResult> Post(string __tenant__, [FromBody] GetTheDashboard? request, CancellationToken cancellationToken)
        {
            request ??= new GetTheDashboard();
            _logger.LogInformation("API POST REQ {Endpoint}, {tenant}", HttpContext.Request.Path, __tenant__);
            var validResult = await HttpContext.RequestServices.GetRequiredService<IValidator<GetTheDashboard>>().ValidateAsync(request, cancellationToken);
            if (!validResult.IsValid)
            {
                _logger.LogWarning("ValidResult Failed {Endpoint}, {ValidResult}", HttpContext.Request.Path, validResult);
                validResult.AddToModelState(this.ModelState);
                return Results.BadRequest(new ValidationProblemDetails(this.ModelState));
            }
            var result = await Mediator.Send(request, cancellationToken);
            return Results.Json(result);
        }
    }
}