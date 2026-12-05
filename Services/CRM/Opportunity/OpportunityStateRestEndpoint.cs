using CRM.Opportunity.Features.UpdatingStateOpportunity.V1;
using CRM.Shared;
using Microsoft.AspNetCore.Mvc;

namespace CRM.Opportunity
{
    /// <summary>A deal's state change as the screens send it: { id, stateId } (the gRPC contract's names); <c>state</c> also works.</summary>
    public sealed record OpportunityStateBody(Guid? Id, Guid? StateId, Guid? State);

    /// <summary>
    /// <c>Opportunitys/v1/ChangeOpportunityState</c> POST { id, stateId }: CrmApiClient.command posts the deal page's state
    /// change. (PUT on the same route, UpdateStateOpportunityEndpoint, takes { id, state }.)
    /// </summary>
    [ApiController]
    [Route("api/{__tenant__}/CRM/Opportunitys/v1")]
    public class OpportunityStateRestEndpoint : RestControllerBase
    {
        public OpportunityStateRestEndpoint(ILogger<OpportunityStateRestEndpoint> logger) : base(logger) { }

        [HttpPost("ChangeOpportunityState")]
        public System.Threading.Tasks.Task<IResult> ChangeState(string __tenant__, [FromBody] OpportunityStateBody body, CancellationToken ct) =>
            Send(new UpdateStateOpportunity(body.Id ?? Guid.Empty, body.StateId ?? body.State ?? Guid.Empty), ct);
    }
}
