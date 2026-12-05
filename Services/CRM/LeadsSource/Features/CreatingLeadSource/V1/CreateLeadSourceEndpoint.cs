using BuildingBlocks.Web;
using FluentValidation;
using Microsoft.AspNetCore.Mvc;

namespace CRM.LeadsSource.Features.CreatingLeadSource.V1
{
    [Route($"api/{{__tenant__}}/{Constants.ModuleName}/CreateLeadSource/v1")]
    [ApiController()]
    public class CreateLeadSourceEndpoint : ServiceControllerBase
    {
        public CreateLeadSourceEndpoint(ILogger<ServiceControllerBase> logger) : base(logger)
        {
        }
        [HttpPost]
        // The standard REST route the client calls (LeadSources/v1); the verb-named route above stays.
        [HttpPost($"~/api/{{__tenant__}}/{Constants.ModuleName}/LeadSources/v1")]
        public async Task<IResult> Post(string __tenant__, [FromBody] CreateLeadSource request, CancellationToken cancellationToken)
        {
            var validResult = await HttpContext.RequestServices.GetRequiredService<IValidator<CreateLeadSource>>().ValidateAsync(request, cancellationToken);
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
