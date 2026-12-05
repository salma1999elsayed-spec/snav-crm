using BuildingBlocks.Web;
using FluentValidation;
using Microsoft.AspNetCore.Mvc;

namespace CRM.OpportunityStage.Features.GettingAllOpportunityStage.V1
{
    [Route($"api/{{__tenant__}}/{Constants.ModuleName}/GetAllOpportunityStage/v1")]
    [Route($"api/{{__tenant__}}/{Constants.ModuleName}/OpportunityStages/v1/all")]
    [ApiController()]
    public class GetAllOpportunityStageEndpoint : ServiceControllerBase
    {
        public GetAllOpportunityStageEndpoint(ILogger<ServiceControllerBase> logger) : base(logger)
        {
        }
        [HttpPost]
        public async Task<IResult> Post(string __tenant__, [FromBody] GetAllOpportunityStage request, CancellationToken cancellationToken)
        {
            _logger.LogInformation("API REQ {Endpoint}, {tenant}", HttpContext.Request.Path, __tenant__);
            var validResult = await HttpContext.RequestServices.GetRequiredService<IValidator<GetAllOpportunityStage>>().ValidateAsync(request, cancellationToken);
            if (!validResult.IsValid)
            {
                _logger.LogWarning("ValidResult Faild {Endpoint}, {ValidResult}", HttpContext.Request.Path, validResult);
                validResult.AddToModelState(this.ModelState);
                return Results.BadRequest(new ValidationProblemDetails(this.ModelState));
            }
            var result = await Mediator.Send(request, cancellationToken);
            return Results.Json(result);
        }

        [HttpGet]
        public async Task<IResult> Get(string __tenant__, CancellationToken cancellationToken)
        {
            var result = await Mediator.Send(new GetAllOpportunityStage(null, ""), cancellationToken);
            return Results.Json(result);
        }
    }
}
