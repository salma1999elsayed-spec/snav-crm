using CRM.CRMConfig;
using System;
namespace CRM.UserManagement.Features
{
    public record UserManagementResult : HasDocCode<Models.UserManagement>
    {
        public string? Id { get; init; }
        public string? UserId { get; set; }
        public string? ManagerUserId { get; set; }
        public string? DepartmentId { get; set; }
        public string? DepartmentName { get; set; }
        public string? RoleId { get; set; }
    }
}