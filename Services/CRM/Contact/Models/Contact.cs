using BuildingBlocks.Core.Model;
using System.ComponentModel.DataAnnotations.Schema;
using System.ComponentModel.DataAnnotations;
namespace CRM.Models
{
    public record Contact : Aggregate<Guid>, CRM.Shared.IHasOwner
    {
        /// <summary>The user this record belongs to (see CRM.Shared.RecordVisibility); null = nobody (admins only).</summary>
        [System.ComponentModel.DataAnnotations.MaxLength(250)]
        public string? OwnerId { get; set; }
        public string? Code { get; set; }
        /// <summary>Id of the matching record in the ERP; set by the ERP sync.</summary>
        public string? ErpId { get; set; }
        public Guid? AccountId { get; set; }
        public string? Title { get; set; }
        public string? FullName { get; set; }
        public string? Email { get; set; }
        public string? Phone { get; set; }
        public string? PhoneExtension { get; set; }
        public string? Fax { get; set; }
        public string? Mobile { get; set; }
        public string? Position { get; set; }

        // New fields
        public string? Salutation { get; set; }
        public string? FirstName { get; set; }
        public string? LastName { get; set; }
        public string? ReportsTo { get; set; }
        /// <summary>
        /// The contact this one reports to (Reports To): another contact of the same
        /// account, its manager. See ContactReportsTo for the rules.
        /// </summary>
        public Guid? ReportsToId { get; set; }
        public string? Description { get; set; }
        public string? Owner { get; set; }
        public string? MailingStreet { get; set; }
        public string? MailingCity { get; set; }
        public string? MailingState { get; set; }
        public string? MailingZip { get; set; }
        public string? MailingCountry { get; set; }
        public Guid? LeadSourceId { get; set; }
        public string Status { get; set; } = "Active"; // "Active" | "Inactive" | "Left Company"

        /// <summary>Why the contact is Inactive or Left Company, and who set it when.</summary>
        [MaxLength(250)]
        public string? DeactivationReason { get; set; }
        public DateTime? DeactivatedAt { get; set; }
        [MaxLength(250)]
        public string? DeactivatedBy { get; set; }
        /// <summary>Optional details given with the status, next to its reason.</summary>
        [MaxLength(500)]
        public string? StatusDetails { get; set; }

        public Contact(string? code, Guid? accountId, string? title, string? fullName, string? email, string? phone, string? phoneExtension, string? fax, string? mobile, string? position)
        {
            Code = code;
            AccountId = accountId;
            Title = title;
            FullName = fullName;
            Email = email;
            Phone = phone;
            PhoneExtension = phoneExtension;
            Fax = fax;
            Mobile = mobile;
            Position = position;
        }

        [ForeignKey("AccountId")]
        public virtual Account? Account { get; set; }
        [ForeignKey("LeadSourceId")]
        public virtual LeadSource? LeadSource { get; set; }
        public virtual ICollection<ActivityContactAttendee> ActivityContactAttendees { get; set; } = new List<ActivityContactAttendee>();
    }
}