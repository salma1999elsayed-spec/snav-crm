using BuildingBlocks.Web;
using FluentValidation;
using Microsoft.AspNetCore.Mvc;
using CRM.Models;

namespace CRM.Leads.Features.GettingAllLead.V1
{
    [Route($"api/{{__tenant__}}/{Constants.ModuleName}/GetAllLead/v1")]
    // The meeting invite picker lists leads (activity-attendee.service candidates).
    [Route($"api/{{__tenant__}}/{Constants.ModuleName}/Leads/v1/all")]
    [ApiController()]
    public class GetAllLeadEndpoint : ServiceControllerBase
    {
        public GetAllLeadEndpoint(ILogger<ServiceControllerBase> logger) : base(logger)
        {
        }
        [HttpPost]
        public async Task<IResult> Post(string __tenant__, [FromBody] GetAllLead request, CancellationToken cancellationToken)
        {
            _logger.LogInformation("API REQ {Endpoint}, {tenant}", HttpContext.Request.Path, __tenant__);
            var validResult = await HttpContext.RequestServices.GetRequiredService<IValidator<GetAllLead>>().ValidateAsync(request, cancellationToken);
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
