

using BuildingBlocks.Web;
using CRM.ActivityType.Features.GettingPageActivityTypes.V1;
using FluentValidation;
using Microsoft.AspNetCore.Mvc;

namespace CRM.ActivityTypes.Features.GettingPageActivityTypes.V1
{

    [Route($"api/{{__tenant__}}/{Constants.ModuleName}/GetPageActivityTypes/v1")]
    [ApiController]
    public class GetPageActivityTypesEndpoint : ServiceControllerBase
    {
        public GetPageActivityTypesEndpoint(ILogger<GetPageActivityTypesEndpoint> logger) : base(logger)
        {
        }
        [HttpGet]
        public async Task<IResult> Get(string __tenant__, [FromBody] GetPageActivityTypes request, CancellationToken cancellationToken)
        {
            _logger.LogInformation("API REQ {Endpoint}, {tenant}", HttpContext.Request.Path, __tenant__);
            var validResult = await HttpContext.RequestServices.GetRequiredService<IValidator<GetPageActivityTypes>>().ValidateAsync(request, cancellationToken);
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

