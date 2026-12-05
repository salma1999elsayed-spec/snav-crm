// CRM/Invoice/Features/DeletingInvoice/V1/DeleteInvoiceEndpoint.cs
using BuildingBlocks.Web;
using Microsoft.AspNetCore.Mvc;
namespace CRM.Invoice.Features.DeletingInvoice.V1
{
    [Route($"api/{{__tenant__}}/{Constants.ModuleName}/DeleteInvoice/v1")]
    [ApiController]
    public class DeleteInvoiceEndpoint : ServiceControllerBase
    {
        public DeleteInvoiceEndpoint(ILogger<ServiceControllerBase> logger) : base(logger) { }
        [HttpPost]
        public async System.Threading.Tasks.Task<IResult> Post(string __tenant__, [FromBody] DeleteInvoice request, CancellationToken cancellationToken)
        {
            var result = await Mediator.Send(request, cancellationToken);
            return Results.Json(result);
        }
    }
}
