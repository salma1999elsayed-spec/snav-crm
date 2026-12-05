using BuildingBlocks.Web;
using FluentValidation;
using Microsoft.AspNetCore.Mvc;

namespace CRM.LeadType.Features.CreatingLeadType.V1
{
    [Route($"api/{{__tenant__}}/{Constants.ModuleName}/CreateLeadType/v1")]
    [ApiController()]
    public class CreateLeadTypeEndpoint : ServiceControllerBase
    {
        public CreateLeadTypeEndpoint(ILogger<ServiceControllerBase> logger) : base(logger)
        {
        }
        [HttpPost]
        // The standard REST route the client calls (LeadTypes/v1); the verb-named route above stays.
        [HttpPost($"~/api/{{__tenant__}}/{Constants.ModuleName}/LeadTypes/v1")]
        public async Task<IResult> Post(string __tenant__, [FromBody] CreateLeadType request, CancellationToken cancellationToken)
        {
            var validResult = await HttpContext.RequestServices.GetRequiredService<IValidator<CreateLeadType>>().ValidateAsync(request, cancellationToken);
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
