using CRM.Case.Features.CreatingCase.V1;
using CRM.Case.Features.DeletingCase.V1;
using CRM.Case.Features.GettingAllCase.V1;
using CRM.Case.Features.GettingByIdCase.V1;
using CRM.Case.Features.GettingPageCase.V1;
using CRM.Case.Features.UpdatingCase.V1;
using CRM.CaseArticle;
using CRM.CaseArticle.Features.CreatingCaseArticle.V1;
using CRM.CaseArticle.Features.DeletingCaseArticle.V1;
using CRM.CaseArticle.Features.GettingAllCaseArticle.V1;
using CRM.CaseEscalation.Features.CreatingCaseEscalation.V1;
using CRM.CaseEscalation.Features.GettingAllCaseEscalation.V1;
using CRM.Shared;
using Microsoft.AspNetCore.Mvc;

namespace CRM.Case
{
    /// <summary>
    /// A case. On an edit a field left out (null) keeps the stored value; the account and contact are set on create.
    /// <c>queueId</c>: "" is none (on an edit: takes the case out of its queue).
    /// </summary>
    public sealed record CaseBody(Guid? Id, string? Subject, string? Description, string? Priority, string? Status, string? Origin,
        Guid? AccountId, Guid? ContactId, string? OwnerId, string? QueueId = null);

    public sealed record CaseListBody(Guid? AccountId, Guid? ContactId, string? Status);

    /// <summary>
    /// A case as the screens read it: flat, with its account's name and its contact's names (as the gRPC CaseResponse).
    /// </summary>
    public sealed record CaseRow(Guid Id, string Subject, string? Description, string Priority, string Status, string? Origin, Guid? AccountId,
        Guid? ContactId, string? OwnerId, string? AccountCode, string? AccountDescription, string? ContactFirstName, string? ContactLastName,
        DateTime? CreatedAt, DateTime? SlaDueDate, bool IsEscalated, Guid? QueueId, string? QueueName)
    {
        public static CaseRow From(CaseResult r) => new(r.Id, r.Subject, r.Description, r.Priority, r.Status, r.Origin, r.AccountId, r.ContactId,
            r.OwnerId, r.Account?.Code,
            string.IsNullOrWhiteSpace(r.Account?.Name) ? r.Account?.Description : r.Account!.Name,
            string.IsNullOrWhiteSpace(r.Contact?.FirstName) && string.IsNullOrWhiteSpace(r.Contact?.LastName) ? r.Contact?.FullName : r.Contact?.FirstName,
            r.Contact?.LastName, r.CreatedAt, r.SlaDueDate, r.IsEscalated, r.QueueId, r.Queue?.Name);
    }

    /// <summary>
    /// Cases: <c>Cases/v1</c> POST, PUT, <c>/{id}</c> GET and DELETE, <c>/page</c> (filters AccountId, ContactId, QueueId,
    /// Status, Priority…), <c>/GetAll</c> and <c>/all</c> { accountId, contactId, status }.
    /// </summary>
    [ApiController]
    [Route("api/{__tenant__}/CRM/Cases/v1")]
    public class CaseRestEndpoints : RestControllerBase
    {
        public CaseRestEndpoints(ILogger<CaseRestEndpoints> logger) : base(logger) { }

        private static System.Threading.Tasks.Task<object?> Row(CaseResult r) => System.Threading.Tasks.Task.FromResult<object?>(CaseRow.From(r));

        /// <summary>A saved case read back by id: the save's answer has no account or contact loaded, so no names.</summary>
        private async System.Threading.Tasks.Task<object?> Saved(CaseResult r) => CaseRow.From(await Mediator.Send(new GetByIdCase(r.Id)));

        [HttpPost]
        public System.Threading.Tasks.Task<IResult> Create(string __tenant__, [FromBody] CaseBody body, CancellationToken ct) =>
            Send(new CreateCase(body.Subject?.Trim() ?? "", TrimOrNull(body.Description), TrimOrNull(body.Priority) ?? "Medium",
                TrimOrNull(body.Status) ?? "New", TrimOrNull(body.Origin), RealId(body.AccountId), RealId(body.ContactId), TrimOrNull(body.OwnerId))
            { QueueId = IdOrNull(body.QueueId) }, ct, Saved);

        [HttpPut]
        public async System.Threading.Tasks.Task<IResult> Update(string __tenant__, [FromBody] CaseBody body, CancellationToken ct)
        {
            if (RealId(body.Id) is not { } id) return Invalid("Id", "Name the case to change.");
            var stored = await Mediator.Send(new GetByIdCase(id), ct);
            return await Send(new UpdateCase(id,
                body.Subject is null ? stored.Subject : body.Subject.Trim(),
                body.Description is null ? stored.Description : TrimOrNull(body.Description),
                TrimOrNull(body.Priority) ?? stored.Priority,
                TrimOrNull(body.Status) ?? stored.Status,
                body.Origin is null ? stored.Origin : TrimOrNull(body.Origin),
                body.OwnerId is null ? stored.OwnerId : TrimOrNull(body.OwnerId)) { QueueId = body.QueueId }, ct, Saved);
        }

        [HttpGet("{id:guid}")]
        public System.Threading.Tasks.Task<IResult> GetById(string __tenant__, Guid id, CancellationToken ct) => Send(new GetByIdCase(id), ct, Row);

        [HttpDelete("{id:guid}")]
        public System.Threading.Tasks.Task<IResult> Delete(string __tenant__, Guid id, CancellationToken ct) => Send(new DeleteCase(id), ct);

        [HttpPost("page")]
        public System.Threading.Tasks.Task<IResult> Page(string __tenant__, [FromBody] RestPageBody body, CancellationToken ct) =>
            Send(new GetPageCases(body.Request), ct, page => System.Threading.Tasks.Task.FromResult<object?>(
                new { items = page.Items.Select(CaseRow.From).ToList(), pageInfo = page.PageInfo }));

        [HttpPost("GetAll")]
        [HttpPost("all")]
        public System.Threading.Tasks.Task<IResult> GetAll(string __tenant__, [FromBody] CaseListBody? body, CancellationToken ct) =>
            Send(new GetAllCase(RealId(body?.AccountId), RealId(body?.ContactId), TrimOrNull(body?.Status)), ct,
                rows => System.Threading.Tasks.Task.FromResult<object?>(new { items = rows.Select(CaseRow.From).ToList() }));
    }

    public sealed record CaseArticleBody(Guid? CaseId, Guid? KnowledgeArticleId);

    /// <summary>A knowledge article attached to a case, flat with its title.</summary>
    public sealed record CaseArticleRow(Guid Id, Guid CaseId, Guid KnowledgeArticleId, string? ArticleTitle, string? ArticleCategory)
    {
        public static CaseArticleRow From(CaseArticleResult r) => new(r.Id, r.CaseId, r.KnowledgeArticleId, r.KnowledgeArticle?.Title,
            r.KnowledgeArticle?.Category);
    }

    /// <summary>Articles on a case: <c>CaseArticles/v1</c> POST { caseId, knowledgeArticleId }, <c>/{id}</c> DELETE, <c>/GetAll</c> and <c>/all</c> { caseId }.</summary>
    [ApiController]
    [Route("api/{__tenant__}/CRM/CaseArticles/v1")]
    public class CaseArticleRestEndpoints : RestControllerBase
    {
        public CaseArticleRestEndpoints(ILogger<CaseArticleRestEndpoints> logger) : base(logger) { }

        [HttpPost]
        public System.Threading.Tasks.Task<IResult> Create(string __tenant__, [FromBody] CaseArticleBody body, CancellationToken ct) =>
            Send(new CreateCaseArticle(body.CaseId ?? Guid.Empty, body.KnowledgeArticleId ?? Guid.Empty), ct,
                r => System.Threading.Tasks.Task.FromResult<object?>(CaseArticleRow.From(r)));

        [HttpDelete("{id:guid}")]
        public System.Threading.Tasks.Task<IResult> Delete(string __tenant__, Guid id, CancellationToken ct) => Send(new DeleteCaseArticle(id), ct);

        [HttpPost("GetAll")]
        [HttpPost("all")]
        public System.Threading.Tasks.Task<IResult> GetAll(string __tenant__, [FromBody] CaseArticleBody body, CancellationToken ct) =>
            RealId(body.CaseId) is not { } caseId
                ? System.Threading.Tasks.Task.FromResult(Invalid("CaseId", "Name the case whose articles to list."))
                : Send(new GetAllCaseArticle(caseId), ct,
                    rows => System.Threading.Tasks.Task.FromResult<object?>(new { items = rows.Select(CaseArticleRow.From).ToList() }));
    }

    public sealed record CaseEscalationBody(Guid? CaseId, string? EscalatedFrom, string? EscalatedTo, string? Reason);

    /// <summary>A case's escalations: <c>CaseEscalations/v1</c> POST (escalates the case), <c>/GetAll</c> and <c>/all</c> { caseId }.</summary>
    [ApiController]
    [Route("api/{__tenant__}/CRM/CaseEscalations/v1")]
    public class CaseEscalationRestEndpoints : RestControllerBase
    {
        public CaseEscalationRestEndpoints(ILogger<CaseEscalationRestEndpoints> logger) : base(logger) { }

        [HttpPost]
        public System.Threading.Tasks.Task<IResult> Create(string __tenant__, [FromBody] CaseEscalationBody body, CancellationToken ct) =>
            Send(new CreateCaseEscalation(body.CaseId ?? Guid.Empty, TrimOrNull(body.EscalatedFrom), TrimOrNull(body.EscalatedTo), TrimOrNull(body.Reason)), ct);

        [HttpPost("GetAll")]
        [HttpPost("all")]
        public System.Threading.Tasks.Task<IResult> GetAll(string __tenant__, [FromBody] CaseEscalationBody body, CancellationToken ct) =>
            RealId(body.CaseId) is not { } caseId
                ? System.Threading.Tasks.Task.FromResult(Invalid("CaseId", "Name the case whose escalations to list."))
                : Send(new GetAllCaseEscalation(caseId), ct, rows => System.Threading.Tasks.Task.FromResult<object?>(new { items = rows }));
    }
}
