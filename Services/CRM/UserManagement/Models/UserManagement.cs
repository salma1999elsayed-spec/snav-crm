using BuildingBlocks.Core.Model;
using System.ComponentModel.DataAnnotations.Schema;

namespace CRM.UserManagement.Models
{
    public record UserManagement : Aggregate<Guid>
    {
        public string? UserId { get; set; }
        public string? ManagerUserId { get; set; }
        public Guid? DepartmentId { get; set; }
        public Guid? RoleId { get; set; }
        [ForeignKey("RoleId")]
        public virtual CRM.Models.Role? Role { get; set; }


    }
}