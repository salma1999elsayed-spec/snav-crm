

    using BuildingBlocks.Web;
    using FluentValidation;
    using MediatR;
    using Microsoft.AspNetCore.Mvc;

    namespace CRM.OpportunityState.Features.GettingPageOpportunityState.V1
    {
        [Route($"api/{{__tenant__}}/{Constants.ModuleName}/GetPageOpportunityState/v1")]
        [ApiController]
        public class GetPageOpportunityStateEndpoint : ServiceControllerBase
        {
            public GetPageOpportunityStateEndpoint(ILogger<ServiceControllerBase> logger) : base(logger) { }


            [HttpGet]
            public async Task<IResult> Get(string __tenant__, [FromBody] GetPageOpportunityState request, CancellationToken cancellationToken)
            {
                _logger.LogInformation("API REQ {Endpoint}, {tenant}", HttpContext.Request.Path, __tenant__);
                var validResult = await HttpContext.RequestServices.GetRequiredService<IValidator<GetPageOpportunityState>>().ValidateAsync(request, cancellationToken);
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


    