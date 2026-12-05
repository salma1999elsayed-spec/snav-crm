using BuildingBlocks.Web;
using FluentValidation;
using Microsoft.AspNetCore.Mvc;

namespace CRM.Ownership.Features.ReassigningOwner.V1
{
    /// <summary>Body of PUT {entity}/v1/{id}/owner.</summary>
    public record ReassignOwnerBody(string OwnerId);

    [ApiController]
    public class ReassignOwnerEndpoint : ServiceControllerBase
    {
        public ReassignOwnerEndpoint(ILogger<ServiceControllerBase> logger) : base(logger) { }

        /// <summary>PUT Accounts|Contacts|Leads|Opportunitys/v1/{id}/owner with { ownerId }: hands the record to that user.</summary>
        [HttpPut($"~/api/{{__tenant__}}/{Constants.ModuleName}/{{entity:regex(^(Accounts|Contacts|Leads|Opportunitys)$)}}/v1/{{id:guid}}/owner")]
        public async System.Threading.Tasks.Task<IResult> Put(string __tenant__, string entity, Guid id,
            [FromBody] ReassignOwnerBody body, CancellationToken cancellationToken)
        {
            var request = new ReassignOwner(entity, id, body.OwnerId ?? string.Empty);
            var validResult = await HttpContext.RequestServices.GetRequiredService<IValidator<ReassignOwner>>().ValidateAsync(request, cancellationToken);
            if (!validResult.IsValid)
            {
                validResult.AddToModelState(this.ModelState);
                return Results.BadRequest(new ValidationProblemDetails(this.ModelState));
            }
            return Results.Json(await Mediator.Send(request, cancellationToken));
        }
    }
}
