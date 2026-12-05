using BuildingBlocks.Web;
using FluentValidation;
using Microsoft.AspNetCore.Mvc;

namespace CRM.LeadsSource.Features.DeletingLeadSource.V1
{

    [Route($"api/{{__tenant__}}/{Constants.ModuleName}/DeleteLeadSource/v1")]
    [ApiController]
    public class DeleteLeadSourceEndpoint: ServiceControllerBase
    {
        public DeleteLeadSourceEndpoint(ILogger<DeleteLeadSourceEndpoint> logger) : base(logger)
        {
        }


        //TODO delete operation should not be done if there was any operation related to this type
        [HttpDelete]
        public async Task<IResult> Delete(string __tenant__, [FromBody] DeleteLeadSource request, CancellationToken cancellationToken)
        {
            var validResult = await HttpContext.RequestServices.GetRequiredService<IValidator<DeleteLeadSource>>().ValidateAsync(request, cancellationToken);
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
