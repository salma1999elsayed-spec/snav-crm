

using BuildingBlocks.Web;
using CRM.AccountType.Features.GettingPageAccountTypes.V1;
using FluentValidation;
using Microsoft.AspNetCore.Mvc;

namespace CRM.AccountTypes.Features.GettingPageAccountTypes.V1
{

    [Route($"api/{{__tenant__}}/{Constants.ModuleName}/GetPageAccountTypes/v1")]
    [ApiController]
    public class GetPageAccountTypesEndpoint : ServiceControllerBase
    {
        public GetPageAccountTypesEndpoint(ILogger<GetPageAccountTypesEndpoint> logger) : base(logger)
        {
        }
        [HttpGet]
        public async Task<IResult> Get(string __tenant__, [FromBody] GetPageAccountTypes request, CancellationToken cancellationToken)
        {
            _logger.LogInformation("API REQ {Endpoint}, {tenant}", HttpContext.Request.Path, __tenant__);
            var validResult = await HttpContext.RequestServices.GetRequiredService<IValidator<GetPageAccountTypes>>().ValidateAsync(request, cancellationToken);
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

