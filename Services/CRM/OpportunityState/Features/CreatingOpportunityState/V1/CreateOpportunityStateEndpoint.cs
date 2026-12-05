

    using BuildingBlocks.Web;
    using FluentValidation;
    using Microsoft.AspNetCore.Mvc;

    namespace CRM.OpportunityState.Features.CreatingOpportunityState.V1
    {
        [Route($"api/{{__tenant__}}/{Constants.ModuleName}/CreateOpportunityState/v1")]
        [ApiController()]
        public class CreateOpportunityStateEndpoint :ServiceControllerBase
        {
            public CreateOpportunityStateEndpoint(ILogger<ServiceControllerBase> logger) : base(logger) 
            {

            }
            [HttpPost]
            public async Task<IResult> Post(string __tenant__, [FromBody] CreateOpportunityState request, CancellationToken cancellationToken)
            {
                var validResult = await HttpContext.RequestServices.GetRequiredService<IValidator<CreateOpportunityState>>().ValidateAsync(request, cancellationToken);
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


    