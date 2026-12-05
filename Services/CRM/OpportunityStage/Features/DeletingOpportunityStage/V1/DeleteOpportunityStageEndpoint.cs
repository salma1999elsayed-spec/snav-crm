using BuildingBlocks.Web;
using FluentValidation;
using Microsoft.AspNetCore.Mvc;

namespace CRM.OpportunityStages.Features.DeletingOpportunityStage.V1
{

    [Route($"api/{{__tenant__}}/{Constants.ModuleName}/DeleteOpportunityStage/v1")]
    [ApiController]
    public class DeleteOpportunityStageEndpoint: ServiceControllerBase
    {
        public DeleteOpportunityStageEndpoint(ILogger<DeleteOpportunityStageEndpoint> logger) : base(logger)
        {
        }


        //TODO delete operation should not be done if there was any operation related to this type
        [HttpDelete]
        public async Task<IResult> Delete(string __tenant__, [FromBody] DeleteOpportunityStage request, CancellationToken cancellationToken)
        {
            var validResult = await HttpContext.RequestServices.GetRequiredService<IValidator<DeleteOpportunityStage>>().ValidateAsync(request, cancellationToken);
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
