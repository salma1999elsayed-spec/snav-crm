// CRM/Role/Models/Role.cs
using BuildingBlocks.Core.Model;
using System.ComponentModel.DataAnnotations.Schema;

namespace CRM.Models
{
    public record Role : Aggregate<Guid>
    {
        public string Name { get; set; }
        public Guid? ParentRoleId { get; set; }

        public Role(string name, Guid? parentRoleId)
        {
            Name = name;
            ParentRoleId = parentRoleId;
        }

        [ForeignKey("ParentRoleId")]
        public virtual CRM.Models.Role? ParentRole { get; set; }
    }
}