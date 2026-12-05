using CRM.Role.Features.CreatingRole.V1;
using CRM.Role.Features.DeletingRole.V1;
using CRM.Role.Features.GettingAllRole.V1;
using CRM.Shared;
using Microsoft.AspNetCore.Mvc;

namespace CRM.Role
{
    /// <summary>A role under its parent ("" for a top role).</summary>
    public sealed record RoleBody(string? Name, string? ParentRoleId);

    /// <summary>The role hierarchy: <c>Roles/v1</c> POST (create), <c>/{id}</c> DELETE, <c>/all</c> POST.</summary>
    [ApiController]
    [Route("api/{__tenant__}/CRM/Roles/v1")]
    public class RoleRestEndpoints : RestControllerBase
    {
        public RoleRestEndpoints(ILogger<RoleRestEndpoints> logger) : base(logger) { }

        [HttpPost]
        public System.Threading.Tasks.Task<IResult> Create(string __tenant__, [FromBody] RoleBody body, CancellationToken ct) =>
            Send(new CreateRole(body.Name?.Trim() ?? "", IdOrNull(body.ParentRoleId)), ct);

        [HttpDelete("{id:guid}")]
        public System.Threading.Tasks.Task<IResult> Delete(string __tenant__, Guid id, CancellationToken ct) =>
            Send(new DeleteRole(id), ct);

        [HttpPost("all")]
        public System.Threading.Tasks.Task<IResult> GetAll(string __tenant__, CancellationToken ct) =>
            Send(new GetAllRole(), ct, rows => System.Threading.Tasks.Task.FromResult<object?>(new { items = rows }));
    }
}
