using BuildingBlocks.Web;
using FluentValidation;
using Microsoft.AspNetCore.Mvc;

namespace CRM.Contacts.Features.DeletingContact.V1
{

    [Route($"api/{{__tenant__}}/{Constants.ModuleName}/Contacts/v1/{{id}}")]
    [ApiController]
    public class DeleteContactEndpoint: ServiceControllerBase
    {
        public DeleteContactEndpoint(ILogger<DeleteContactEndpoint> logger) : base(logger)
        {
        }


        //TODO delete operation should not be done if there was any operation related to this type
        [HttpDelete]
        public async Task<IResult> Delete(string __tenant__, [FromRoute] Guid id, CancellationToken cancellationToken)
        {
            var request = new DeleteContact(id);
            var validResult = await HttpContext.RequestServices.GetRequiredService<IValidator<DeleteContact>>().ValidateAsync(request, cancellationToken);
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
