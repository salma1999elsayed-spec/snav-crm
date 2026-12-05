namespace CRM.ActivityLeadAttendee
{
    public record ActivityLeadAttendeeResult(Guid Id, Guid? ActivityId, Guid? LeadId, ActivityRes? Activity, LeadRes? Lead);
    public record ActivityRes(string? Subject, System.DateTime? StartDateTime);
    public record LeadRes(string? FirstName, string? LastName, string? Company);
}