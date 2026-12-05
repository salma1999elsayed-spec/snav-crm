using BuildingBlocks.Web;
using FluentValidation;
using Microsoft.AspNetCore.Mvc;

namespace CRM.TaskComment.Features.CreatingTaskComment.V1
{
    [Route($"api/{{__tenant__}}/{Constants.ModuleName}/CreateTaskComment/v1")]
    [ApiController()]
    public class CreateTaskCommentEndpoint : ServiceControllerBase
    {
        public CreateTaskCommentEndpoint(ILogger<ServiceControllerBase> logger) : base(logger)
        {
        }
        [HttpPost]
        public async  Task<IResult> Post(string __tenant__, [FromBody] CreateTaskComment request, CancellationToken cancellationToken)
        {
            var validResult = await HttpContext.RequestServices.GetRequiredService<IValidator<CreateTaskComment>>().ValidateAsync(request, cancellationToken);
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
