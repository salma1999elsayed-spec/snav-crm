// CRM/Contract/Features/UpdatingContract/V1/UpdateContractEndpoint.cs
using BuildingBlocks.Web;
using FluentValidation;
using Microsoft.AspNetCore.Mvc;
namespace CRM.Contract.Features.UpdatingContract.V1
{
    [Route($"api/{{__tenant__}}/{Constants.ModuleName}/UpdateContract/v1")]
    [ApiController]
    public class UpdateContractEndpoint : ServiceControllerBase
    {
        public UpdateContractEndpoint(ILogger<ServiceControllerBase> logger) : base(logger) { }
        [HttpPut]
        public async System.Threading.Tasks.Task<IResult> Post(string __tenant__, [FromBody] UpdateContract request, CancellationToken cancellationToken)
        {
            var validResult = await HttpContext.RequestServices.GetRequiredService<IValidator<UpdateContract>>().ValidateAsync(request, cancellationToken);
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