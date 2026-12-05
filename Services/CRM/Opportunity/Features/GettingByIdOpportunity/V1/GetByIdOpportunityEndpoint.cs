using BuildingBlocks.Web;
using FluentValidation;
using Microsoft.AspNetCore.Mvc;

namespace CRM.Opportunity.Features.GettingByIdOpportunity.V1
{
    [Route($"api/{{__tenant__}}/{Constants.ModuleName}/Opportunitys/v1/{{id}}")]
    [ApiController]
    public class GetByIdOpportunityEndpoint : ServiceControllerBase
    {
        public GetByIdOpportunityEndpoint(ILogger<ServiceControllerBase> logger) : base(logger)
        {
        }
        [HttpGet]
        public async Task<IResult> Get(string __tenant__, [FromRoute] Guid id, CancellationToken cancellationToken)
        {
            var request = new GetByIdOpportunity(id);
            _logger.LogInformation("API REQ {Endpoint}, {tenant}", HttpContext.Request.Path, __tenant__);
            var validResult = await HttpContext.RequestServices.GetRequiredService<IValidator<GetByIdOpportunity>>().ValidateAsync(request, cancellationToken);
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
