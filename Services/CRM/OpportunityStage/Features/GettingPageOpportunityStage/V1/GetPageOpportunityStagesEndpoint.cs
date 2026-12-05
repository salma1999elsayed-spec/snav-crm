

using BuildingBlocks.Web;
using CRM.OpportunityStage.Features.GettingPageOpportunityStages.V1;
using FluentValidation;
using Microsoft.AspNetCore.Mvc;

namespace CRM.OpportunityStages.Features.GettingPageOpportunityStages.V1
{

    [Route($"api/{{__tenant__}}/{Constants.ModuleName}/GetPageOpportunityStages/v1")]
    [Route($"api/{{__tenant__}}/{Constants.ModuleName}/OpportunityStages/v1/page")]
    [ApiController]
    public class GetPageOpportunityStagesEndpoint : ServiceControllerBase
    {
        public GetPageOpportunityStagesEndpoint(ILogger<GetPageOpportunityStagesEndpoint> logger) : base(logger)
        {
        }
        [HttpPost]
        public async Task<IResult> Post(string __tenant__, [FromBody] GetPageOpportunityStages request, CancellationToken cancellationToken)
        {
            _logger.LogInformation("API REQ {Endpoint}, {tenant}", HttpContext.Request.Path, __tenant__);
            var validResult = await HttpContext.RequestServices.GetRequiredService<IValidator<GetPageOpportunityStages>>().ValidateAsync(request, cancellationToken);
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

