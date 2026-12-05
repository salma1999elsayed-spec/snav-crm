using BuildingBlocks.Web;
using FluentValidation;
using Microsoft.AspNetCore.Mvc;

namespace CRM.LeadsSource.Features.GettingAllLeadSource.V1
{
    [Route($"api/{{__tenant__}}/{Constants.ModuleName}/GetAllLeadSource/v1")]
    [Route($"api/{{__tenant__}}/{Constants.ModuleName}/LeadSources/v1/all")]
    [ApiController()]
    public class GetAllLeadSourceEndpoint : ServiceControllerBase
    {
        public GetAllLeadSourceEndpoint(ILogger<ServiceControllerBase> logger) : base(logger)
        {
        }
        [HttpPost]
        public async Task<IResult> Post(string __tenant__, [FromBody] GetAllLeadSource request, CancellationToken cancellationToken)
        {
            _logger.LogInformation("API REQ {Endpoint}, {tenant}", HttpContext.Request.Path, __tenant__);
            var validResult = await HttpContext.RequestServices.GetRequiredService<IValidator<GetAllLeadSource>>().ValidateAsync(request, cancellationToken);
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
