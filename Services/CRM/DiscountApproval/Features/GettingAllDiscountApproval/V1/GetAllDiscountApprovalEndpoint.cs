// CRM/DiscountApproval/Features/GettingAllDiscountApproval/V1/GetAllDiscountApprovalEndpoint.cs
using BuildingBlocks.Web;
using Microsoft.AspNetCore.Mvc;
namespace CRM.DiscountApproval.Features.GettingAllDiscountApproval.V1
{
    [Route($"api/{{__tenant__}}/{Constants.ModuleName}/GetAllDiscountApproval/v1")]
    [ApiController]
    public class GetAllDiscountApprovalEndpoint : ServiceControllerBase
    {
        public GetAllDiscountApprovalEndpoint(ILogger<ServiceControllerBase> logger) : base(logger) { }
        [HttpGet]
        // The standard REST route the client calls (DiscountApprovals/v1/GetAll); the verb-named route above stays.
        [HttpPost($"~/api/{{__tenant__}}/{Constants.ModuleName}/DiscountApprovals/v1/GetAll")]
        public async System.Threading.Tasks.Task<IResult> Get(string __tenant__, [FromBody] GetAllDiscountApproval request, CancellationToken cancellationToken)
        {
            var result = await Mediator.Send(request, cancellationToken);
            return Results.Json(result);
        }
    }
}