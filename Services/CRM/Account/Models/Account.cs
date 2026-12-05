using BuildingBlocks.Core.Model;
using System.ComponentModel.DataAnnotations;
using System.ComponentModel.DataAnnotations.Schema;
namespace CRM.Models
{
    public record Account : Aggregate<Guid>, CRM.Shared.IHasOwner
    {
        /// <summary>The user this record belongs to (see CRM.Shared.RecordVisibility); null = nobody (admins only).</summary>
        [System.ComponentModel.DataAnnotations.MaxLength(250)]
        public string? OwnerId { get; set; }
        public string? Code { get; set; }
        /// <summary>Id of the matching record in the ERP; set by the ERP sync.</summary>
        public string? ErpId { get; set; }
        public string? Name { get; set; }
        [MaxLength(100)]
        public string? Description { get; set; }
        [MaxLength(100)]
        public string? ArabicDescription { get; set; }
        [MaxLength(255)]
        public string? Email { get; set; }
        public string? Phone { get; set; }
        public string? Fax { get; set; }
        public string? Url { get; set; }
        public string? Address { get; set; }
        public string? Note { get; set; }

        /// <summary>An inactive account stays on record but is no longer worked; DeactivationReason says why.</summary>
        public bool IsActive { get; set; } = true;
        [MaxLength(250)]
        public string? DeactivationReason { get; set; }
        public DateTime? DeactivatedAt { get; set; }
        [MaxLength(250)]
        public string? DeactivatedBy { get; set; }
        public int? TotalEmployees { get; set; }
        public decimal? AnnualRevenue { get; set; }
        public string? OwnerName { get; set; }
        [MaxLength(255)]
        public string? BoardChairmanName { get; set; }
        public string? HrdirectorName { get; set; }

        // New fields
        public Guid? ParentAccountId { get; set; }
        /// <summary>The account's key contact: the person the account is dealt with through.</summary>
        public Guid? PrimaryContactId { get; set; }
        public Guid? AccountClassificationId { get; set; }
        public Guid? AccountLifecycleStatusId { get; set; }
        public Guid? IndustryId { get; set; }

        public string? BillingStreet { get; set; }
        public string? BillingCity { get; set; }
        public string? BillingState { get; set; }
        public string? BillingZip { get; set; }
        public string? BillingCountry { get; set; }

        public string? ShippingStreet { get; set; }
        public string? ShippingCity { get; set; }
        public string? ShippingState { get; set; }
        public string? ShippingZip { get; set; }
        public string? ShippingCountry { get; set; }

        /// <summary>The account's currency: the Code of one of the workspace's CRM currencies (Currency table).</summary>
        public string? CurrencyCode { get; set; }

        public Account(string? code, string? description, string? arabicDescription, string? email, string? phone, string? fax, string? url, string? address, string? note, int? totalEmployees, decimal? annualRevenue, string? ownerName, string? boardChairmanName, string? hrdirectorName, string? salesDirectorName, string? chiefExecutiveOfficerName, string? trainingDirectorName, string? serviceSupportDirectorName, string? financialDirectorName, string? itdirectorName, string? operationsDirectorName, string? environment, string? locationOnMap, string? cityId, Guid? accountTypeId, Guid? sectorId)
        {
            Code = code;
            Description = description;
            ArabicDescription = arabicDescription;
            Email = email;
            Phone = phone;
            Fax = fax;
            Url = url;
            Address = address;
            Note = note;
            TotalEmployees = totalEmployees;
            AnnualRevenue = annualRevenue;
            OwnerName = ownerName;
            BoardChairmanName = boardChairmanName;
            HrdirectorName = hrdirectorName;
            SalesDirectorName = salesDirectorName;
            ChiefExecutiveOfficerName = chiefExecutiveOfficerName;
            TrainingDirectorName = trainingDirectorName;
            ServiceSupportDirectorName = serviceSupportDirectorName;
            FinancialDirectorName = financialDirectorName;
            ItdirectorName = itdirectorName;
            OperationsDirectorName = operationsDirectorName;
            Environment = environment;
            LocationOnMap = locationOnMap;
            CityId = cityId;
            AccountTypeId = accountTypeId;
            SectorId = sectorId;
        }

        public string? SalesDirectorName { get; set; }
        [MaxLength(255)]
        public string? ChiefExecutiveOfficerName { get; set; }
        public string? TrainingDirectorName { get; set; }
        public string? ServiceSupportDirectorName { get; set; }
        public string? FinancialDirectorName { get; set; }
        public string? ItdirectorName { get; set; }
        public string? OperationsDirectorName { get; set; }
        [Column(TypeName = "ntext")]
        public string? Environment { get; set; }
        public string? LocationOnMap { get; set; }

        public string? CityId { get; set; }
        public Guid? AccountTypeId { get; set; }
        public Guid? SectorId { get; set; }

        public virtual ICollection<Activity> Activities { get; set; } = new List<Activity>();
        public virtual ICollection<Contact> Contacts { get; set; } = new List<Contact>();
        public virtual ICollection<Opportunity> Opportunities { get; set; } = new List<Opportunity>();
        [ForeignKey("AccountTypeId")]
        public virtual AccountType? AccountType { get; set; }
        [ForeignKey("SectorId")]
        public virtual Sector? Sector { get; set; }
        [ForeignKey("ParentAccountId")]
        public virtual Account? ParentAccount { get; set; }

       [ForeignKey("AccountClassificationId")]
public virtual CRM.Models.AccountClassification? AccountClassification { get; set; }

        [ForeignKey("AccountLifecycleStatusId")]
        public virtual CRM.Models.AccountLifecycleStatus? AccountLifecycleStatus { get; set; }
        [ForeignKey("IndustryId")]
        public virtual CRM.Models.Industry? Industry { get; set; }
    }
}