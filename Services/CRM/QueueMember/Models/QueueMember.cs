using BuildingBlocks.Core.Model;
using System.ComponentModel.DataAnnotations.Schema;

namespace CRM.Models
{
    public record QueueMember : Aggregate<Guid>
    {
        public Guid QueueId { get; set; }
        public string UserId { get; set; }

        public QueueMember(Guid queueId, string userId)
        {
            QueueId = queueId;
            UserId = userId;
        }

        [ForeignKey("QueueId")]
        public virtual CRM.Models.Queue? Queue { get; set; }
    }
}