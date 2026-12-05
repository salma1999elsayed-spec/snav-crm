using CRM.RecordHistory.Features.GettingRecordHistory.V1;
using CRM.Shared;
using Microsoft.AspNetCore.Mvc;

namespace CRM.RecordHistory
{
    public sealed record RecordHistoryBody(string? EntityName, Guid RecordId);

    /// <summary><c>RecordHistories/v1/GetAll</c> and <c>/all</c> POST { entityName, recordId }: a record's history, newest first.</summary>
    [ApiController]
    [Route("api/{__tenant__}/CRM/RecordHistories/v1")]
    public class RecordHistoryRestEndpoints : RestControllerBase
    {
        public RecordHistoryRestEndpoints(ILogger<RecordHistoryRestEndpoints> logger) : base(logger) { }

        [HttpPost("GetAll")]
        [HttpPost("all")]
        public System.Threading.Tasks.Task<IResult> GetAll(string __tenant__, [FromBody] RecordHistoryBody body, CancellationToken ct)
        {
            if (string.IsNullOrWhiteSpace(body.EntityName) || body.RecordId == Guid.Empty)
                return System.Threading.Tasks.Task.FromResult(Invalid("RecordId", "Name the record (entityName and recordId) whose history to read."));
            return Send(new GetRecordHistory(body.EntityName.Trim(), body.RecordId), ct,
                rows => System.Threading.Tasks.Task.FromResult<object?>(new { items = rows }));
        }
    }
}
