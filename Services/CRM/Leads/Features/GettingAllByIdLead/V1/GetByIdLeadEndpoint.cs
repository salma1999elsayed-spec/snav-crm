using BuildingBlocks.Web;
using CRM.Leads.Features.GettingAllByIdLead.V1;
using FluentValidation;
using Microsoft.AspNetCore.Mvc;

namespace CRM.Leads.Features.GettingByIdLead.V1
{
    [Route($"api/{{__tenant__}}/{Constants.ModuleName}/Leads/v1/{{id}}")]
    [ApiController]
    public class GetByIdLeadEndpoint : ServiceControllerBase
    {
        public GetByIdLeadEndpoint(ILogger<ServiceControllerBase> logger) : base(logger)
        {
        }
        [HttpGet]
        public async Task<IResult> Get(string __tenant__, [FromRoute] Guid id, CancellationToken cancellationToken)
        {
            var request = new GetAllByIdLead(id);
            _logger.LogInformation("API REQ {Endpoint}, {tenant}", HttpContext.Request.Path, __tenant__);
            var validResult = await HttpContext.RequestServices.GetRequiredService<IValidator<GetAllByIdLead>>().ValidateAsync(request, cancellationToken);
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
