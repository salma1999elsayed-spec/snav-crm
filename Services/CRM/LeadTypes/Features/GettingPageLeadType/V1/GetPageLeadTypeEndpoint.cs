

using BuildingBlocks.Web;

using FluentValidation;
using Microsoft.AspNetCore.Mvc;

namespace CRM.LeadsType.Features.GettingPageLeadType.V1
{

    [Route($"api/{{__tenant__}}/{Constants.ModuleName}/GetPageLeadType/v1")]
    [Route($"api/{{__tenant__}}/{Constants.ModuleName}/LeadTypes/v1/page")]
    [ApiController]
    public class GetPageLeadTypeEndpoint : ServiceControllerBase
    {
        public GetPageLeadTypeEndpoint(ILogger<GetPageLeadTypeEndpoint> logger) : base(logger)
        {
        }
        [HttpPost]
        public async Task<IResult> Post(string __tenant__, [FromBody] GetPageLeadType request, CancellationToken cancellationToken)
        {
            _logger.LogInformation("API REQ {Endpoint}, {tenant}", HttpContext.Request.Path, __tenant__);
            var validResult = await HttpContext.RequestServices.GetRequiredService<IValidator<GetPageLeadType>>().ValidateAsync(request, cancellationToken);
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

