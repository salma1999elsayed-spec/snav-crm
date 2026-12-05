using CRM.OpportunityContactRole.Features.CreatingOpportunityContactRole.V1;
using CRM.OpportunityContactRole.Features.DeletingOpportunityContactRole.V1;
using CRM.OpportunityContactRole.Features.GettingAllOpportunityContactRole.V1;
using CRM.Shared;
using Microsoft.AspNetCore.Mvc;

namespace CRM.OpportunityContactRole
{
    public sealed record OpportunityContactRoleBody(Guid? OpportunityId, Guid? ContactId, string? Role, bool? IsPrimary);

    /// <summary>
    /// A contact's role on a deal (Decision Maker, ...): <c>OpportunityContactRoles/v1</c> POST (add; a converted lead's
    /// contact becomes the deal's primary one), <c>/{id}</c> DELETE, <c>/GetAll</c> and <c>/all</c> POST { opportunityId }.
    /// </summary>
    [ApiController]
    [Route("api/{__tenant__}/CRM/OpportunityContactRoles/v1")]
    public class OpportunityContactRoleRestEndpoints : RestControllerBase
    {
        public OpportunityContactRoleRestEndpoints(ILogger<OpportunityContactRoleRestEndpoints> logger) : base(logger) { }

        [HttpPost]
        public System.Threading.Tasks.Task<IResult> Create(string __tenant__, [FromBody] OpportunityContactRoleBody body, CancellationToken ct) =>
            Send(new CreateOpportunityContactRole(body.OpportunityId ?? Guid.Empty, body.ContactId ?? Guid.Empty, body.Role?.Trim() ?? "",
                body.IsPrimary ?? false), ct);

        [HttpDelete("{id:guid}")]
        public System.Threading.Tasks.Task<IResult> Delete(string __tenant__, Guid id, CancellationToken ct) =>
            Send(new DeleteOpportunityContactRole(id), ct);

        [HttpPost("GetAll")]
        [HttpPost("all")]
        public System.Threading.Tasks.Task<IResult> GetAll(string __tenant__, [FromBody] OpportunityContactRoleBody body, CancellationToken ct)
        {
            if (body.OpportunityId is not { } id || id == Guid.Empty)
                return System.Threading.Tasks.Task.FromResult(Invalid("OpportunityId", "Name the opportunity whose contact roles to list."));
            return Send(new GetAllOpportunityContactRole(id), ct, rows => System.Threading.Tasks.Task.FromResult<object?>(new { items = rows }));
        }
    }
}
