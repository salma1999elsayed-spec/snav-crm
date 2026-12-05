using BuildingBlocks.Web;
using FluentValidation;
using Microsoft.AspNetCore.Mvc;

namespace CRM.Sector.Features.GettingAllSector.V1
{
    [Route($"api/{{__tenant__}}/{Constants.ModuleName}/GetAllSector/v1")]
    [Route($"api/{{__tenant__}}/{Constants.ModuleName}/Sectors/v1/all")]
    // CrmApiClient.lookupAll posts {Entity}/v1/lookup/all (the account form's sectors).
    [Route($"api/{{__tenant__}}/{Constants.ModuleName}/Sectors/v1/lookup/all")]
    [ApiController()]
    public class GetAllSectorEndpoint : ServiceControllerBase
    {
        public GetAllSectorEndpoint(ILogger<ServiceControllerBase> logger) : base(logger)
        {
        }
        [HttpGet]
        public async Task<IResult> Post(string __tenant__, [FromBody] GetAllSector request, CancellationToken cancellationToken)
        {
            _logger.LogInformation("API REQ {Endpoint}, {tenant}", HttpContext.Request.Path, __tenant__);
            var validResult = await HttpContext.RequestServices.GetRequiredService<IValidator<GetAllSector>>().ValidateAsync(request, cancellationToken);
            if (!validResult.IsValid)
            {
                _logger.LogWarning("ValidResult Faild {Endpoint}, {ValidResult}", HttpContext.Request.Path, validResult);
                validResult.AddToModelState(this.ModelState);
                return Results.BadRequest(new ValidationProblemDetails(this.ModelState));
            }
            var result = await Mediator.Send(request, cancellationToken);
            return Results.Json(result);
        }

        /// <summary>The web client's lookup call (POST Sectors/v1/all); the body is optional, {} reads every sector.</summary>
        [HttpPost]
        public Task<IResult> PostAll(string __tenant__, [FromBody] GetAllSector? request, CancellationToken cancellationToken)
            => Post(__tenant__, request ?? new GetAllSector(null), cancellationToken);
    }
}
