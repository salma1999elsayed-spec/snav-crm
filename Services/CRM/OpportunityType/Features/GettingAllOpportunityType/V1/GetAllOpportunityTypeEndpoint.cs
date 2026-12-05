using BuildingBlocks.Web;
using FluentValidation;
using Microsoft.AspNetCore.Mvc;

namespace CRM.OpportunityType.Features.GettingAllOpportunityType.V1
{
    [Route($"api/{{__tenant__}}/{Constants.ModuleName}/GetAllOpportunityType/v1")]
    [ApiController()]
    public class GetAllOpportunityTypeEndpoint : ServiceControllerBase
    {
        public GetAllOpportunityTypeEndpoint(ILogger<ServiceControllerBase> logger) : base(logger)
        {
        }
        [HttpGet]
        // The standard REST route the client calls (OpportunityTypes/v1/all); the verb-named route above stays.
        [HttpPost($"~/api/{{__tenant__}}/{Constants.ModuleName}/OpportunityTypes/v1/all")]
        public async Task<IResult> Post(string __tenant__, [FromBody] GetAllOpportunityType request, CancellationToken cancellationToken)
        {
            _logger.LogInformation("API REQ {Endpoint}, {tenant}", HttpContext.Request.Path, __tenant__);
            var validResult = await HttpContext.RequestServices.GetRequiredService<IValidator<GetAllOpportunityType>>().ValidateAsync(request, cancellationToken);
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
