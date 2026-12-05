using BuildingBlocks.Core.Model;

namespace CRM.Models
{
    /// <summary>
    /// One change to a tracked field of a record, written by the server as the change is saved:
    /// an opportunity's stage, an account's type, lifecycle status or active state. Values are the
    /// labels users see (a stage's name, not its id). CreatedBy and CreatedAt say who and when.
    /// </summary>
    public record RecordHistory : Aggregate<Guid>
    {
        public string EntityName { get; set; }
        public Guid RecordId { get; set; }
        public string Field { get; set; }
        public string? OldValue { get; set; }
        public string? NewValue { get; set; }

        public RecordHistory(string entityName, Guid recordId, string field, string? oldValue, string? newValue)
        {
            EntityName = entityName;
            RecordId = recordId;
            Field = field;
            OldValue = oldValue;
            NewValue = newValue;
        }
    }
}
