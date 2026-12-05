// CRM/DiscountApproval/Features/DecidingDiscountApproval/V1/DecideDiscountApprovalEndpoint.cs
using BuildingBlocks.Web;
using FluentValidation;
using Microsoft.AspNetCore.Mvc;
namespace CRM.DiscountApproval.Features.DecidingDiscountApproval.V1
{
    [Route($"api/{{__tenant__}}/{Constants.ModuleName}/DecideDiscountApproval/v1")]
    [ApiController]
    public class DecideDiscountApprovalEndpoint : ServiceControllerBase
    {
        public DecideDiscountApprovalEndpoint(ILogger<ServiceControllerBase> logger) : base(logger) { }
        [HttpPut]
        // The standard REST route the client calls (DiscountApprovals/v1/DecideDiscountApproval); the verb-named route above stays.
        [HttpPost($"~/api/{{__tenant__}}/{Constants.ModuleName}/DiscountApprovals/v1/DecideDiscountApproval")]
        public async System.Threading.Tasks.Task<IResult> Post(string __tenant__, [FromBody] DecideDiscountApproval request, CancellationToken cancellationToken)
        {
            var validResult = await HttpContext.RequestServices.GetRequiredService<IValidator<DecideDiscountApproval>>().ValidateAsync(request, cancellationToken);
            if (!validResult.IsValid)
            {
                validResult.AddToModelState(this.ModelState);
                return Results.BadRequest(new ValidationProblemDetails(this.ModelState));
            }
            var result = await Mediator.Send(request, cancellationToken);
            return Results.Json(result);
        }
    }
}