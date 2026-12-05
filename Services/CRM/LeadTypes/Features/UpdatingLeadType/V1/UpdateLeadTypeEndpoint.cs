using BuildingBlocks.Web;
using FluentValidation;
using Microsoft.AspNetCore.Mvc;

namespace CRM.LeadType.Features.UpdatingLeadType.V1
{
    [Route($"api/{{__tenant__}}/{Constants.ModuleName}/UpdateLeadType/v1")]
    [ApiController()]
    public class UpdateLeadTypeEndpoint : ServiceControllerBase
    {
        public UpdateLeadTypeEndpoint(ILogger<ServiceControllerBase> logger) : base(logger)
        {
        }
        [HttpPut]
        public async Task<IResult> Post(string __tenant__, [FromBody] UpdateLeadType request, CancellationToken cancellationToken)
        {
            var validResult = await HttpContext.RequestServices.GetRequiredService<IValidator<UpdateLeadType>>().ValidateAsync(request, cancellationToken);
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
