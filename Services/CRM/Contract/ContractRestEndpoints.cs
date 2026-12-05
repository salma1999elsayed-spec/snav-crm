using CRM.Contract.Features.CreatingContract.V1;
using CRM.Contract.Features.DeletingContract.V1;
using CRM.Contract.Features.GettingAllContract.V1;
using CRM.Contract.Features.GettingPageContract.V1;
using CRM.Contract.Features.UpdatingContract.V1;
using CRM.Shared;
using Microsoft.AspNetCore.Mvc;

namespace CRM.Contract
{
    /// <summary>A contract. A blank number is given the next CT-… number; on an edit a description left out keeps the stored one.</summary>
    public sealed record ContractBody(Guid? Id, string? ContractNumber, Guid? AccountId, Guid? OpportunityId, DateTime? StartDate, DateTime? EndDate,
        string? Status, string? RenewalTerms, decimal? ContractValue, string? Description);

    public sealed record ContractListBody(Guid? AccountId, string? Status, DateTime? From, DateTime? To);

    /// <summary>
    /// Contracts: <c>Contracts/v1</c> POST, PUT (terms and status moves), <c>/{id}</c> DELETE (Draft only), <c>/page</c>,
    /// <c>/GetAll</c> and <c>/all</c> { accountId, status }.
    /// </summary>
    [ApiController]
    [Route("api/{__tenant__}/CRM/Contracts/v1")]
    public class ContractRestEndpoints : RestControllerBase
    {
        public ContractRestEndpoints(ILogger<ContractRestEndpoints> logger) : base(logger) { }

        [HttpPost]
        public System.Threading.Tasks.Task<IResult> Create(string __tenant__, [FromBody] ContractBody body, CancellationToken ct) =>
            Send(new CreateContract(body.ContractNumber?.Trim() ?? "", body.AccountId ?? Guid.Empty, RealId(body.OpportunityId), body.StartDate,
                body.EndDate, string.IsNullOrWhiteSpace(body.Status) ? "Draft" : body.Status!, TrimOrNull(body.RenewalTerms), body.ContractValue,
                TrimOrNull(body.Description)), ct);

        [HttpPut]
        public System.Threading.Tasks.Task<IResult> Update(string __tenant__, [FromBody] ContractBody body, CancellationToken ct) =>
            RealId(body.Id) is not { } id
                ? System.Threading.Tasks.Task.FromResult(Invalid("Id", "Name the contract to change."))
                : Send(new UpdateContract(id, body.StartDate, body.EndDate, body.Status?.Trim() ?? "", TrimOrNull(body.RenewalTerms),
                    body.ContractValue, body.Description), ct);

        [HttpDelete("{id:guid}")]
        public System.Threading.Tasks.Task<IResult> Delete(string __tenant__, Guid id, CancellationToken ct) => Send(new DeleteContract(id), ct);

        [HttpPost("page")]
        public System.Threading.Tasks.Task<IResult> Page(string __tenant__, [FromBody] RestPageBody body, CancellationToken ct) =>
            Send(new GetPageContracts(body.Request), ct);

        [HttpPost("GetAll")]
        [HttpPost("all")]
        public System.Threading.Tasks.Task<IResult> GetAll(string __tenant__, [FromBody] ContractListBody? body, CancellationToken ct) =>
            Send(new GetAllContract(RealId(body?.AccountId), TrimOrNull(body?.Status), body?.From, body?.To), ct,
                rows => System.Threading.Tasks.Task.FromResult<object?>(new { items = rows }));
    }
}
