using BuildingBlocks.Web;
using CRM.LeadState.Features.UpdatingLeadState.V1;
using FluentValidation;
using Microsoft.AspNetCore.Mvc;

namespace CRM.Leads.Features.LeadChangeStatus.V1
{
    
    [Route($"api/{{__tenant__}}/{Constants.ModuleName}/Leads/v1/ChangeLeadState")]
    [ApiController()]
    public class LeadChangeStatusEndpoint : ServiceControllerBase
    {
        public LeadChangeStatusEndpoint(ILogger<ServiceControllerBase> logger) : base(logger)
        {
        }
        [HttpPost]
        public async Task<IResult> Post(string __tenant__, [FromBody] ChangeLeadStatus request, CancellationToken cancellationToken)
        {
            var validResult = await HttpContext.RequestServices.GetRequiredService<IValidator<ChangeLeadStatus>>().ValidateAsync(request, cancellationToken);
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
