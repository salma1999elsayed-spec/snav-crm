


using CRM.CRMConfig;

namespace CRM.ActivityEmployeeAttendee.Features
{
    using CRM.Models;

    public record ActivityEmployeeAttendeeResult : HasDocCode<ActivityEmployeeAttendee>
    {
        public string? Id { get; set; }
       public string? ActivityId { get; set; }
       public string? UserId { get; set; }





    }
}
