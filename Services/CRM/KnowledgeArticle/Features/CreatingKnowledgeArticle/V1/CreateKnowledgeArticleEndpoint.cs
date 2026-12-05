// CRM/KnowledgeArticle/Features/CreatingKnowledgeArticle/V1/CreateKnowledgeArticleEndpoint.cs
using BuildingBlocks.Web;
using FluentValidation;
using Microsoft.AspNetCore.Mvc;
namespace CRM.KnowledgeArticle.Features.CreatingKnowledgeArticle.V1
{
    [Route($"api/{{__tenant__}}/{Constants.ModuleName}/CreateKnowledgeArticle/v1")]
    [ApiController()]
    public class CreateKnowledgeArticleEndpoint : ServiceControllerBase
    {
        public CreateKnowledgeArticleEndpoint(ILogger<ServiceControllerBase> logger) : base(logger) { }
        [HttpPost]
        public async System.Threading.Tasks.Task<IResult> Post(string __tenant__, [FromBody] CreateKnowledgeArticle request, CancellationToken cancellationToken)
        {
            var validResult = await HttpContext.RequestServices.GetRequiredService<IValidator<CreateKnowledgeArticle>>().ValidateAsync(request, cancellationToken);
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