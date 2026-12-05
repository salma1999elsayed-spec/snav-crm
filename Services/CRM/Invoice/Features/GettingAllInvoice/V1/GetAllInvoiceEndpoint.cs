// CRM/Invoice/Features/GettingAllInvoice/V1/GetAllInvoiceEndpoint.cs
using BuildingBlocks.Web;
using Microsoft.AspNetCore.Mvc;
namespace CRM.Invoice.Features.GettingAllInvoice.V1
{
    [Route($"api/{{__tenant__}}/{Constants.ModuleName}/GetAllInvoice/v1")]
    [ApiController]
    public class GetAllInvoiceEndpoint : ServiceControllerBase
    {
        public GetAllInvoiceEndpoint(ILogger<ServiceControllerBase> logger) : base(logger) { }
        [HttpPost]
        public async System.Threading.Tasks.Task<IResult> Post(string __tenant__, [FromBody] GetAllInvoice request, CancellationToken cancellationToken)
        {
            var result = await Mediator.Send(request, cancellationToken);
            return Results.Json(result);
        }
    }
}
