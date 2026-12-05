

using BuildingBlocks.Web;
using CRM.Contact.Features.GettingPageContacts.V1;
using CRM.Leads.Features.GettingPageLead.V1;
using FluentValidation;
using Microsoft.AspNetCore.Mvc;

namespace CRM.LeadsState.Features.GettingPageLeadState.V1
{

    [Route($"api/{{__tenant__}}/{Constants.ModuleName}/GetPageLeadState/v1")]
    [Route($"api/{{__tenant__}}/{Constants.ModuleName}/LeadStates/v1/page")]
    [ApiController]
    public class GetPageLeadStateEndpoint : ServiceControllerBase
    {
        public GetPageLeadStateEndpoint(ILogger<GetPageLeadStateEndpoint> logger) : base(logger)
        {
        }
        [HttpPost]
        public async Task<IResult> Post(string __tenant__, [FromBody] GetPageLeadState request, CancellationToken cancellationToken)
        {
            _logger.LogInformation("API REQ {Endpoint}, {tenant}", HttpContext.Request.Path, __tenant__);
            var validResult = await HttpContext.RequestServices.GetRequiredService<IValidator<GetPageLeadState>>().ValidateAsync(request, cancellationToken);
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

