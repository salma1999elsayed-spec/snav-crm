
using BuildingBlocks.Core.Model;

namespace CRM.SendEmail.Models
{
    public record SendEmail : Aggregate<Guid>
    {
        public string? Name { get; set; }
        public string? Subject { get; set; }
        public string? Email { get; set; }
        public string? body { get; set; }
        public string? Type { get; set; }

    }
}




