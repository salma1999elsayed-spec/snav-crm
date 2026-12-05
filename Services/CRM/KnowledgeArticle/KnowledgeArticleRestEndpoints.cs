using CRM.KnowledgeArticle.Features.CreatingKnowledgeArticle.V1;
using CRM.KnowledgeArticle.Features.DeletingKnowledgeArticle.V1;
using CRM.KnowledgeArticle.Features.GettingAllKnowledgeArticle.V1;
using CRM.KnowledgeArticle.Features.GettingPageKnowledgeArticle.V1;
using CRM.KnowledgeArticle.Features.UpdatingKnowledgeArticle.V1;
using CRM.Shared;
using Microsoft.AspNetCore.Mvc;

namespace CRM.KnowledgeArticle
{
    /// <summary>A knowledge article as the screens send it (the edit sends every field).</summary>
    public sealed record KnowledgeArticleBody(Guid? Id, string? Title, string? Body, string? Category, Guid? CaseId, bool? IsPublished,
        string? ArticleNumber, string? UrlName, string? Summary, string? PublicationStatus, string? ValidationStatus, bool? VisibleInternal,
        bool? VisibleCustomer, string? Owner, int? ViewCount, string? ModifiedBy);

    public sealed record KnowledgeArticleListBody(string? Category, bool? PublishedOnly);

    /// <summary>
    /// Knowledge: <c>KnowledgeArticles/v1</c> POST, PUT, <c>/{id}</c> DELETE, <c>/page</c> (search; filters Id in,
    /// PublicationStatus…), <c>/GetAll</c> and <c>/all</c> { category, publishedOnly }.
    /// </summary>
    [ApiController]
    [Route("api/{__tenant__}/CRM/KnowledgeArticles/v1")]
    public class KnowledgeArticleRestEndpoints : RestControllerBase
    {
        public KnowledgeArticleRestEndpoints(ILogger<KnowledgeArticleRestEndpoints> logger) : base(logger) { }

        [HttpPost]
        public System.Threading.Tasks.Task<IResult> Create(string __tenant__, [FromBody] KnowledgeArticleBody body, CancellationToken ct) =>
            Send(new CreateKnowledgeArticle(body.Title?.Trim() ?? "", TrimOrNull(body.Body), TrimOrNull(body.Category), RealId(body.CaseId),
                body.IsPublished ?? false)
            {
                ArticleNumber = TrimOrNull(body.ArticleNumber),
                UrlName = TrimOrNull(body.UrlName),
                Summary = TrimOrNull(body.Summary),
                PublicationStatus = TrimOrNull(body.PublicationStatus),
                ValidationStatus = TrimOrNull(body.ValidationStatus),
                VisibleInternal = body.VisibleInternal ?? true,
                VisibleCustomer = body.VisibleCustomer ?? false,
                Owner = TrimOrNull(body.Owner),
            }, ct);

        [HttpPut]
        public System.Threading.Tasks.Task<IResult> Update(string __tenant__, [FromBody] KnowledgeArticleBody body, CancellationToken ct) =>
            RealId(body.Id) is not { } id
                ? System.Threading.Tasks.Task.FromResult(Invalid("Id", "Name the article to change."))
                : Send(new UpdateKnowledgeArticle(id, body.Title?.Trim() ?? "", body.Body, TrimOrNull(body.Category), TrimOrNull(body.UrlName),
                    body.Summary, TrimOrNull(body.PublicationStatus), TrimOrNull(body.ValidationStatus), body.VisibleInternal ?? true,
                    body.VisibleCustomer ?? false, TrimOrNull(body.Owner), body.ViewCount ?? 0, TrimOrNull(body.ModifiedBy)), ct);

        [HttpDelete("{id:guid}")]
        public System.Threading.Tasks.Task<IResult> Delete(string __tenant__, Guid id, CancellationToken ct) => Send(new DeleteKnowledgeArticle(id), ct);

        [HttpPost("page")]
        public System.Threading.Tasks.Task<IResult> Page(string __tenant__, [FromBody] RestPageBody body, CancellationToken ct) =>
            Send(new GetPageKnowledgeArticles(body.Request), ct);

        [HttpPost("GetAll")]
        [HttpPost("all")]
        public System.Threading.Tasks.Task<IResult> GetAll(string __tenant__, [FromBody] KnowledgeArticleListBody? body, CancellationToken ct) =>
            Send(new GetAllKnowledgeArticle(TrimOrNull(body?.Category), body?.PublishedOnly), ct,
                rows => System.Threading.Tasks.Task.FromResult<object?>(new { items = rows }));
    }
}
