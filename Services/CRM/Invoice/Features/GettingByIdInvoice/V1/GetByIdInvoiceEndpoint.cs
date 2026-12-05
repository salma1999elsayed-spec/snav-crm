// CRM/Invoice/Features/GettingByIdInvoice/V1/GetByIdInvoiceEndpoint.cs
using BuildingBlocks.Web;
using Microsoft.AspNetCore.Mvc;
namespace CRM.Invoice.Features.GettingByIdInvoice.V1
{
    [Route($"api/{{__tenant__}}/{Constants.ModuleName}/GetByIdInvoice/v1")]
    [ApiController]
    public class GetByIdInvoiceEndpoint : ServiceControllerBase
    {
        public GetByIdInvoiceEndpoint(ILogger<ServiceControllerBase> logger) : base(logger) { }
        [HttpPost]
        public async System.Threading.Tasks.Task<IResult> Post(string __tenant__, [FromBody] GetByIdInvoice request, CancellationToken cancellationToken)
        {
            var result = await Mediator.Send(request, cancellationToken);
            return Results.Json(result);
        }
    }
}
