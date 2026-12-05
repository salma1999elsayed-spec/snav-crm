


using BuildingBlocks.Core.Model;

namespace CRM.Department.Models
{
    public record Department : Aggregate<Guid>
    {
        public string? Name { get; set; }
        public Guid? ManagerUserId { get; set; }

    }
}




