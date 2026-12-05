
using CRM.CRMConfig;
using System;

namespace CRM.SendEmail.Features
{
    public record SendEmailResult : HasDocCode<Models.SendEmail>
    {
        public string? Id { get; init; }
        public string? Name { get; set; }
        public string? Subject { get; set; }
        public string? Email { get; set; }
        public string? body { get; set; }
        public string? Type { get; set; }
        public string? SenderId { get; set; }
    }
}


