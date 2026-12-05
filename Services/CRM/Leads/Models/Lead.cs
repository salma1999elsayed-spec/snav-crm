using BuildingBlocks.Core.Model;
using System.ComponentModel.DataAnnotations.Schema;
namespace CRM.Models
{
    public record Lead : Aggregate<Guid>, CRM.Shared.IHasOwner
    {
        /// <summary>The user this record belongs to (see CRM.Shared.RecordVisibility); null = nobody (admins only).</summary>
        [System.ComponentModel.DataAnnotations.MaxLength(250)]
        public string? OwnerId { get; set; }
        // Identity
        public string? Salutation { get; set; }
        public string FirstName { get; set; }
        public string LastName { get; set; }
        public string Company { get; set; }
        public string? Title { get; set; }
        public string? Website { get; set; }

        public string? Code { get; set; }
        public string? Description { get; set; }
        public string? ArabicDescription { get; set; }
        public decimal? Amount { get; set; }
        [Column(TypeName = "date")]
        public DateTime? ExpectedCloseDate { get; set; }
        public string? Note { get; set; }

        // Get in Touch
        public string? Phone { get; set; }
        public string? Email { get; set; }

        // Address
        public string? Street { get; set; }
        public string? City { get; set; }
        public string? StateProvince { get; set; }
        public string? Country { get; set; }
        public string? ZipPostalCode { get; set; }

        // Segment
        public string? Industry { get; set; }
        public int? NumberOfEmployees { get; set; }
        public decimal? AnnualRevenue { get; set; }

        // Settings
        public bool EmailOptOut { get; set; } = false;

        // Conversion tracking
        public bool IsConverted { get; set; } = false;
        /// <summary>The contact and opportunity the lead became (ConvertedContactId / ConvertedOpportunityId); the account is AccountId.</summary>
        public Guid? ConvertedContactId { get; set; }
        public Guid? ConvertedOpportunityId { get; set; }

        public Guid? LeadSourceId { get; set; }
        public Guid? LeadStateId { get; set; }
        public string? CurrencyId { get; set; }
        public Guid? AccountId { get; set; }
        public Guid? LeadTypeId { get; set; }
        public string? AssignTo { get; set; }
        public Guid? QueueId { get; set; }
        /// <summary>The campaign that brought the lead in (Primary Campaign Source); its deal is attributed to it on conversion.</summary>
        public Guid? PrimaryCampaignId { get; set; }
        /// <summary>The channel the lead came in on (CRM.Shared.SourceChannels: a canonical name, Unknown when not known).</summary>
        public string SourceChannel { get; set; } = CRM.Shared.SourceChannels.Unknown;
        [ForeignKey("QueueId")]
        public virtual Queue? Queue { get; set; }
        public Lead(string firstName, string lastName, string company, string? salutation, string? title, string? website,
            string? code, string? description, string? arabicDescription, decimal? amount, DateTime? expectedCloseDate, string? note,
            string? phone, string? email,
            string? street, string? city, string? stateProvince, string? country, string? zipPostalCode,
            string? industry, int? numberOfEmployees, decimal? annualRevenue, bool emailOptOut,
            Guid? leadSourceId, Guid? leadStateId, string? currencyId, Guid? accountId, Guid? leadTypeId, string? assignTo)
        {
            FirstName = firstName;
            LastName = lastName;
            Company = company;
            Salutation = salutation;
            Title = title;
            Website = website;
            Code = code;
            Description = description;
            ArabicDescription = arabicDescription;
            Amount = amount;
            ExpectedCloseDate = expectedCloseDate;
            Note = note;
            Phone = phone;
            Email = email;
            Street = street;
            City = city;
            StateProvince = stateProvince;
            Country = country;
            ZipPostalCode = zipPostalCode;
            Industry = industry;
            NumberOfEmployees = numberOfEmployees;
            AnnualRevenue = annualRevenue;
            EmailOptOut = emailOptOut;
            LeadSourceId = leadSourceId;
            LeadStateId = leadStateId;
            CurrencyId = currencyId;
            AccountId = accountId;
            LeadTypeId = leadTypeId;
            AssignTo = assignTo;
        }

        public virtual Account? Account { get; set; }
        public virtual LeadSource? LeadSource { get; set; }
        public virtual LeadState? LeadState { get; set; }
        public virtual LeadType? LeadType { get; set; }
    }
}
