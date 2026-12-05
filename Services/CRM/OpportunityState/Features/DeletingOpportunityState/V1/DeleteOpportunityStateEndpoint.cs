

    using BuildingBlocks.Web;
    using FluentValidation;
    using Microsoft.AspNetCore.Mvc;

    namespace CRM.OpportunityState.Features.DeletingOpportunityState.V1
    {
        [Route($"api/{{__tenant__}}/{Constants.ModuleName}/DeleteOpportunityState/v1")]
        [ApiController]
        public class DeleteOpportunityStateEndpoint : ServiceControllerBase
        {
            public DeleteOpportunityStateEndpoint(ILogger<DeleteOpportunityStateEndpoint> logger) : base(logger)
            {
            }

            //TODO delete operation should not be done if there was any operation related to this type
            [HttpDelete]
            public async Task<IResult> Delete(string __tenant__, [FromBody] DeleteOpportunityState request, CancellationToken cancellationToken)
            {
                var validResult = await HttpContext.RequestServices.GetRequiredService<IValidator<DeleteOpportunityState>>().ValidateAsync(request, cancellationToken);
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


    