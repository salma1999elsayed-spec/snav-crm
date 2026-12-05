

using BuildingBlocks.Web;
using CRM.ActivityPriority.Features.GettingPageActivityPrioritys.V1;
using FluentValidation;
using Microsoft.AspNetCore.Mvc;

namespace CRM.ActivityPrioritys.Features.GettingPageActivityPrioritys.V1
{

    [Route($"api/{{__tenant__}}/{Constants.ModuleName}/GetPageActivityPrioritys/v1")]
    [ApiController]
    public class GetPageActivityPrioritysEndpoint : ServiceControllerBase
    {
        public GetPageActivityPrioritysEndpoint(ILogger<GetPageActivityPrioritysEndpoint> logger) : base(logger)
        {
        }
        [HttpGet]
        public async Task<IResult> Get(string __tenant__, [FromBody] GetPageActivityPrioritys request, CancellationToken cancellationToken)
        {
            _logger.LogInformation("API REQ {Endpoint}, {tenant}", HttpContext.Request.Path, __tenant__);
            var validResult = await HttpContext.RequestServices.GetRequiredService<IValidator<GetPageActivityPrioritys>>().ValidateAsync(request, cancellationToken);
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

