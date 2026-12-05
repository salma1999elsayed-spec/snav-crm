
using CRM.CRMConfig;
using System;

namespace CRM.Meeting.Features
{
    public record MeetingResult : HasDocCode<Models.Meeting>
    {
        public string? Id { get; init; }
        public string? Title { get; set; }
        public string? Description { get; set; }
        public string? ContactName { get; set; }
        public string? ContactId { get; set; }
        public DateTime From { get; set; }
        public DateTime To { get; set; }
        public string? MeetingUrl { get; set; }

    }
}


