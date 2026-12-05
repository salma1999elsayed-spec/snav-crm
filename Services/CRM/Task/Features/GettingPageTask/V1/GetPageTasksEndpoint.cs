

using BuildingBlocks.Web;
using CRM.Task.Features.GettingPageTasks.V1;
using FluentValidation;
using Microsoft.AspNetCore.Mvc;

namespace CRM.Tasks.Features.GettingPageTasks.V1
{

    [Route($"api/{{__tenant__}}/{Constants.ModuleName}/Tasks/v1/page")]
    [ApiController]
    public class GetPageTasksEndpoint : ServiceControllerBase
    {
        public GetPageTasksEndpoint(ILogger<GetPageTasksEndpoint> logger) : base(logger)
        {
        }
        [HttpPost]
        public async Task<IResult> Post(string __tenant__, [FromBody] GetPageTasks request, CancellationToken cancellationToken)
        {
            _logger.LogInformation("API REQ {Endpoint}, {tenant}", HttpContext.Request.Path, __tenant__);
            var validResult = await HttpContext.RequestServices.GetRequiredService<IValidator<GetPageTasks>>().ValidateAsync(request, cancellationToken);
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

