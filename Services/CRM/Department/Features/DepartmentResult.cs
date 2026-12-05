
using CRM.CRMConfig;
using System;

namespace CRM.Department.Features
{
    public record DepartmentResult : HasDocCode<Models.Department>
    {
        public string? Id { get; init; }
        public string? Name { get; init; }
        public string? ManagerUserId { get; init; }

    }
}


