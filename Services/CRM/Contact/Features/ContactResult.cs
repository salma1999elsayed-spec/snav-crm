using CRM.CRMConfig;
namespace CRM.Contact.Features
{
    using BuildingBlocks.Core.Model;
    using CRM.Models;
    public record ContactResult : HasDocCode<Contact>
    {
        public string Id { get; set; }
        public string? Code { get; set; }
        public string? AccountId { get; set; }
        public string? Title { get; set; }
        public string? FullName { get; set; }
        public string? Email { get; set; }
        public string? Phone { get; set; }
        public string? PhoneExtension { get; set; }
        public string? Fax { get; set; }
        public string? Mobile { get; set; }
        public string? Position { get; set; }

        public string? Salutation { get; set; }
        public string? FirstName { get; set; }
        public string? LastName { get; set; }
        public string? ReportsTo { get; set; }
        /// <summary>The contact this one reports to, and its name (filled on reads).</summary>
        public string? ReportsToId { get; set; }
        public string? ReportsToName { get; set; }
        public string? Description { get; set; }
        public string? Owner { get; set; }
        public string? MailingStreet { get; set; }
        public string? MailingCity { get; set; }
        public string? MailingState { get; set; }
        public string? MailingZip { get; set; }
        public string? MailingCountry { get; set; }
        /// <summary>The user who created the contact (their id).</summary>
        public string? CreatedBy { get; set; }
        public string? LeadSourceId { get; set; }
        public string Status { get; set; } = "Active";
        public string? DeactivationReason { get; set; }
        public DateTime? DeactivatedAt { get; set; }
        public string? DeactivatedBy { get; set; }
        public string? StatusDetails { get; set; }
        /// <summary>When the contact last changed, and who changed it (user id).</summary>
        public DateTime? LastModified { get; set; }
        public string? LastModifiedBy { get; set; }
        /// <summary>When it was created, for lists that show the newest first.</summary>
        public DateTime? CreatedAt { get; set; }

        public Accountresponse? Account { get; set; }
        public LeadSourceRes? LeadSource { get; set; }
    }
    public record Accountresponse
    {
        public string Id { get; set; }
        public string? Code { get; set; } = string.Empty;
        public string? Description { get; set; } = string.Empty;
        public string? ArabicDescription { get; set; } = string.Empty;
        public string? Email { get; set; } = string.Empty;
    }
}