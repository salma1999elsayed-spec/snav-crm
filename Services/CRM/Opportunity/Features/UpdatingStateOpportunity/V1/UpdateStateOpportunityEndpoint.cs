using BuildingBlocks.Web;
using FluentValidation;
using Microsoft.AspNetCore.Mvc;

namespace CRM.Opportunity.Features.UpdatingStateOpportunity.V1
{
    [Route($"api/{{__tenant__}}/{Constants.ModuleName}/Opportunitys/v1/ChangeOpportunityState")]
    [ApiController()]
    public class UpdateStateOpportunityEndpoint : ServiceControllerBase
    {
        public UpdateStateOpportunityEndpoint(ILogger<ServiceControllerBase> logger) : base(logger)
        {
        }
        [HttpPut]
        public async Task<IResult> Post(string __tenant__, [FromBody] UpdateStateOpportunity request, CancellationToken cancellationToken)
        {
            var validResult = await HttpContext.RequestServices.GetRequiredService<IValidator<UpdateStateOpportunity>>().ValidateAsync(request, cancellationToken);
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
