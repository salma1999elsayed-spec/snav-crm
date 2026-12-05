using BuildingBlocks.Web;
using FluentValidation;
using Microsoft.AspNetCore.Mvc;

namespace CRM.LeadState.Features.CreatingLeadState.V1
{
    [Route($"api/{{__tenant__}}/{Constants.ModuleName}/CreateLeadState/v1")]
    [ApiController()]
    public class CreateLeadStateEndpoint : ServiceControllerBase
    {
        public CreateLeadStateEndpoint(ILogger<ServiceControllerBase> logger) : base(logger) { }

        [HttpPost]
        // The standard REST route the client calls (LeadStates/v1); the verb-named route above stays.
        [HttpPost($"~/api/{{__tenant__}}/{Constants.ModuleName}/LeadStates/v1")]
        public async Task<IResult> Post(string __tenant__, [FromBody] CreateLeadState request, CancellationToken cancellationToken)
        {
            var validResult = await HttpContext.RequestServices.GetRequiredService<IValidator<CreateLeadState>>().ValidateAsync(request, cancellationToken);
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
