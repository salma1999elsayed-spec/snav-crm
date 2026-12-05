// CRM/Role/RoleResult.cs
namespace CRM.Role
{
    public record RoleResult(Guid Id, string Name, Guid? ParentRoleId);
}