using CRM.Campaign.Features.CreatingCampaign.V1;
using CRM.Campaign.Features.DeletingCampaign.V1;
using CRM.Campaign.Features.GettingAllCampaign.V1;
using CRM.Campaign.Features.GettingByIdCampaign.V1;
using CRM.Campaign.Features.GettingCampaignRollups.V1;
using CRM.Campaign.Features.GettingPageCampaign.V1;
using CRM.Campaign.Features.UpdatingCampaign.V1;
using CRM.CampaignMember.Features.CreatingCampaignMember.V1;
using CRM.CampaignMember.Features.DeletingCampaignMember.V1;
using CRM.CampaignMember.Features.GettingPageCampaignMember.V1;
using CRM.CampaignMember.Features.UpdatingCampaignMember.V1;
using CRM.Shared;
using Microsoft.AspNetCore.Mvc;

namespace CRM.Campaign
{
    /// <summary>
    /// A campaign as the screens send it. <c>parentCampaignId</c> is text: "" is none on a create and keeps the stored
    /// parent on an edit; the empty Guid removes it on an edit.
    /// </summary>
    public sealed record CampaignBody(Guid? Id, string? Name, string? CampaignType, string? Status, DateTime? StartDate, DateTime? EndDate,
        string? Description, string? ParentCampaignId, decimal? BudgetedCost, decimal? ActualCost, decimal? ExpectedRevenue, int? NumSent,
        bool? IsActive);

    /// <summary>A campaign with its member roll-ups, counted from its members when it is read.</summary>
    public sealed record CampaignRow(Guid Id, string Name, string? CampaignType, string Status, DateTime? StartDate, DateTime? EndDate,
        string? Description, Guid? ParentCampaignId, decimal? BudgetedCost, decimal? ActualCost, decimal? ExpectedRevenue, int? NumSent,
        bool IsActive, DateTime? CreatedAt, int NumberOfLeads, int NumberOfConvertedLeads, int NumberOfContacts, int NumberOfResponses)
    {
        public static CampaignRow From(CampaignResult c, CampaignMemberRollup r) => new(c.Id, c.Name, c.CampaignType, c.Status, c.StartDate,
            c.EndDate, c.Description, c.ParentCampaignId, c.BudgetedCost, c.ActualCost, c.ExpectedRevenue, c.NumSent, c.IsActive, c.CreatedAt,
            r.NumberOfLeads, r.NumberOfConvertedLeads, r.NumberOfContacts, r.NumberOfResponses);
    }

    /// <summary>
    /// Campaigns: <c>Campaigns/v1</c> POST (create), PUT (edit), <c>/{id}</c> GET and DELETE, <c>/all</c>, <c>/page</c> and
    /// <c>/getallbyids</c> POST. Every read carries the member roll-ups (Leads, Converted Leads, Contacts, Responses).
    /// </summary>
    [ApiController]
    [Route("api/{__tenant__}/CRM/Campaigns/v1")]
    public class CampaignRestEndpoints : RestControllerBase
    {
        public CampaignRestEndpoints(ILogger<CampaignRestEndpoints> logger) : base(logger) { }

        [HttpPost]
        public async System.Threading.Tasks.Task<IResult> Create(string __tenant__, [FromBody] CampaignBody body, CancellationToken ct)
        {
            var request = new CreateCampaign(body.Name?.Trim() ?? "", EmptyToNull(body.CampaignType),
                string.IsNullOrWhiteSpace(body.Status) ? "Planned" : body.Status!, body.StartDate, body.EndDate, EmptyToNull(body.Description),
                IdOrNull(body.ParentCampaignId), body.BudgetedCost, body.ActualCost, body.ExpectedRevenue, body.NumSent, body.IsActive ?? true);
            return await Send(request, ct, async c => (object?)await WithRollups(c, ct));
        }

        [HttpPut]
        public async System.Threading.Tasks.Task<IResult> Update(string __tenant__, [FromBody] CampaignBody body, CancellationToken ct)
        {
            if (body.Id is not { } id || id == Guid.Empty) return Invalid("Id", "Name the campaign to change.");
            var clear = Guid.TryParse(body.ParentCampaignId, out var asked) && asked == Guid.Empty;
            var request = new UpdateCampaign(id, body.Name?.Trim() ?? "", EmptyToNull(body.CampaignType),
                string.IsNullOrWhiteSpace(body.Status) ? "Planned" : body.Status!, body.StartDate, body.EndDate, EmptyToNull(body.Description),
                body.BudgetedCost, body.ActualCost, body.ExpectedRevenue, body.NumSent, body.IsActive ?? true,
                ParentCampaignId: IdOrNull(body.ParentCampaignId), ClearParent: clear);
            return await Send(request, ct, async c => (object?)await WithRollups(c, ct));
        }

        [HttpGet("{id:guid}")]
        public System.Threading.Tasks.Task<IResult> GetById(string __tenant__, Guid id, CancellationToken ct) =>
            Send(new GetByIdCampaign(id), ct, async c => (object?)await WithRollups(c, ct));

        [HttpDelete("{id:guid}")]
        public System.Threading.Tasks.Task<IResult> Delete(string __tenant__, Guid id, CancellationToken ct) =>
            Send(new DeleteCampaign(id), ct);

        [HttpPost("all")]
        public System.Threading.Tasks.Task<IResult> GetAll(string __tenant__, CancellationToken ct) =>
            Send(new GetAllCampaign(ActiveOnly: null), ct, async rows => (object?)new { items = await WithRollups(rows, ct) });

        [HttpPost("getallbyids")]
        public System.Threading.Tasks.Task<IResult> GetAllByIds(string __tenant__, [FromBody] RestIdsBody body, CancellationToken ct)
        {
            var ids = body.Guids;
            return Send(new GetAllCampaign(ActiveOnly: null), ct,
                async rows => (object?)new { items = await WithRollups(rows.Where(c => ids.Contains(c.Id)).ToList(), ct) });
        }

        [HttpPost("page")]
        public System.Threading.Tasks.Task<IResult> Page(string __tenant__, [FromBody] RestPageBody body, CancellationToken ct) =>
            Send(new GetPageCampaign(null, body.Request.Search ?? "") { grpcReq = body.Request }, ct,
                async page => (object?)new { items = await WithRollups(page.Items, ct), pageInfo = page.PageInfo });

        private async System.Threading.Tasks.Task<CampaignRow> WithRollups(CampaignResult campaign, CancellationToken ct) =>
            (await WithRollups(new List<CampaignResult> { campaign }, ct))[0];

        private async System.Threading.Tasks.Task<List<CampaignRow>> WithRollups(List<CampaignResult> campaigns, CancellationToken ct)
        {
            var rollups = campaigns.Count == 0
                ? new Dictionary<Guid, CampaignMemberRollup>()
                : await Mediator.Send(new GetCampaignRollups(campaigns.Select(c => c.Id).ToList()), ct);
            return campaigns.Select(c => CampaignRow.From(c, rollups.TryGetValue(c.Id, out var r) ? r : CampaignMemberRollup.None)).ToList();
        }

        private static string? EmptyToNull(string? value) => string.IsNullOrWhiteSpace(value) ? null : value;
    }

    /// <summary>A lead or a contact joining a campaign: one of the two ids ("" for the other).</summary>
    public sealed record CampaignMemberBody(Guid? Id, Guid? CampaignId, string? LeadId, string? ContactId, string? Status);

    /// <summary>
    /// Campaign members: <c>CampaignMembers/v1</c> POST (add a lead or contact), PUT (its status), <c>/{id}</c> DELETE,
    /// <c>/page</c> POST (of campaigns, leads or contacts, by the filters CampaignId / LeadId / ContactId).
    /// </summary>
    [ApiController]
    [Route("api/{__tenant__}/CRM/CampaignMembers/v1")]
    public class CampaignMemberRestEndpoints : RestControllerBase
    {
        public CampaignMemberRestEndpoints(ILogger<CampaignMemberRestEndpoints> logger) : base(logger) { }

        [HttpPost]
        public System.Threading.Tasks.Task<IResult> Create(string __tenant__, [FromBody] CampaignMemberBody body, CancellationToken ct) =>
            Send(new CreateCampaignMember(body.CampaignId ?? Guid.Empty, IdOrNull(body.LeadId), IdOrNull(body.ContactId),
                string.IsNullOrWhiteSpace(body.Status) ? "Sent" : body.Status!), ct);

        [HttpPut]
        public System.Threading.Tasks.Task<IResult> Update(string __tenant__, [FromBody] CampaignMemberBody body, CancellationToken ct) =>
            Send(new UpdateCampaignMember(body.Id ?? Guid.Empty, body.Status ?? ""), ct);

        [HttpDelete("{id:guid}")]
        public System.Threading.Tasks.Task<IResult> Delete(string __tenant__, Guid id, CancellationToken ct) =>
            Send(new DeleteCampaignMember(id), ct);

        [HttpPost("page")]
        public System.Threading.Tasks.Task<IResult> Page(string __tenant__, [FromBody] RestPageBody body, CancellationToken ct) =>
            Send(new GetPageCampaignMembers(body.Request), ct);
    }
}
