// CRM/EmailMessage/Features/CreatingEmailMessage/V1/CreateEmailMessageEndpoint.cs
using BuildingBlocks.Web;
using FluentValidation;
using Microsoft.AspNetCore.Mvc;
namespace CRM.EmailMessage.Features.CreatingEmailMessage.V1
{
    [Route($"api/{{__tenant__}}/{Constants.ModuleName}/CreateEmailMessage/v1")]
    [ApiController()]
    public class CreateEmailMessageEndpoint : ServiceControllerBase
    {
        public CreateEmailMessageEndpoint(ILogger<ServiceControllerBase> logger) : base(logger) { }

        [HttpPost]
        public async System.Threading.Tasks.Task<IResult> Post(string __tenant__, [FromBody] CreateEmailMessage request, CancellationToken cancellationToken)
        {
            var validResult = await HttpContext.RequestServices.GetRequiredService<IValidator<CreateEmailMessage>>().ValidateAsync(request, cancellationToken);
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