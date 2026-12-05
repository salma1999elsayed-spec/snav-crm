// CRM/CaseArticle/Features/CreatingCaseArticle/V1/CreateCaseArticleEndpoint.cs
using BuildingBlocks.Web;
using FluentValidation;
using Microsoft.AspNetCore.Mvc;
namespace CRM.CaseArticle.Features.CreatingCaseArticle.V1
{
    [Route($"api/{{__tenant__}}/{Constants.ModuleName}/CreateCaseArticle/v1")]
    [ApiController()]
    public class CreateCaseArticleEndpoint : ServiceControllerBase
    {
        public CreateCaseArticleEndpoint(ILogger<ServiceControllerBase> logger) : base(logger) { }
        [HttpPost]
        public async System.Threading.Tasks.Task<IResult> Post(string __tenant__, [FromBody] CreateCaseArticle request, CancellationToken cancellationToken)
        {
            var validResult = await HttpContext.RequestServices.GetRequiredService<IValidator<CreateCaseArticle>>().ValidateAsync(request, cancellationToken);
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