


using CRM.CRMConfig;

namespace CRM.Account.Features
{
    using BuildingBlocks.Core.Model;
    using CRM.Models;

    public record AccountResult : HasDocCode<Account>
    {
        /// <summary>When it was created, for lists that show the newest first.</summary>
        public DateTime? CreatedAt { get; set; }
        public string Id { get; set; }
        /// <summary>The user who created the account (their id).</summary>
        public string? CreatedBy { get; set; }

        public string? Code { get; set; } = string.Empty;


        public string? Description { get; set; } = string.Empty;

        public string? ArabicDescription { get; set; } = string.Empty;

        public string? Email { get; set; } = string.Empty;

        public string? Phone { get; set; } = string.Empty;

        public string? Fax { get; set; } = string.Empty;

        public string? Url { get; set; } = string.Empty;

        public string Address { get; set; } = string.Empty;
        public string? Name { get; set; }
        public string? ParentAccountId { get; set; }
        public string? PrimaryContactId { get; set; }
        public string? AccountClassificationId { get; set; }
        public string? AccountLifecycleStatusId { get; set; }
        public string? IndustryId { get; set; }
        public string? BillingStreet { get; set; }
        public string? BillingCity { get; set; }
        public string? BillingState { get; set; }
        public string? BillingZip { get; set; }
        public string? BillingCountry { get; set; }
        public string? CurrencyCode { get; set; }
        public string? ShippingStreet { get; set; }
        public string? ShippingCity { get; set; }
        public string? ShippingState { get; set; }
        public string? ShippingZip { get; set; }
        public string? ShippingCountry { get; set; }
        public string? CityId { get; set; }

        public string? Note { get; set; } = string.Empty;

        public string? AccountTypeId { get; set; }

        public string? SectorId { get; set; }

        public int? TotalEmployees { get; set; }

        public decimal? AnnualRevenue { get; set; }

        public string? OwnerName { get; set; } = string.Empty;

        public string? BoardChairmanName { get; set; } = string.Empty;

        public string? HrdirectorName { get; set; } = string.Empty;

        public string? SalesDirectorName { get; set; } = string.Empty;

        public string? ChiefExecutiveOfficerName { get; set; } = string.Empty;

        public string? TrainingDirectorName { get; set; } = string.Empty;

        public string? ServiceSupportDirectorName { get; set; } = string.Empty;

        public string? FinancialDirectorName { get; set; } = string.Empty;

        public string? ItdirectorName { get; set; } = string.Empty;

        public string? OperationsDirectorName { get; set; } = string.Empty;

        public string? Environment { get; set; } = string.Empty;

        public string? LocationOnMap { get; set; } = string.Empty;
        public string? Notice { get; set; } = string.Empty;
        public bool IsActive { get; set; } = true;
        public string? DeactivationReason { get; set; }
        public DateTime? DeactivatedAt { get; set; }
        public string? DeactivatedBy { get; set; }
        //public string? LastModifiedBy { get; set; }
        public   AccountTypeRes? AccountType { get; set; }

        public   CityRespons? City { get; set; }
        public   Sectorres? Sector { get; set; }
        public AccountClassificationRes? AccountClassification { get; set; }
        public AccountLifecycleStatusRes? AccountLifecycleStatus { get; set; }
        public IndustryRes? Industry { get; set; }
        /// <summary>
        /// The account's field history, newest first. Filled by GetById only: the gateway has no
        /// RecordHistories route, so Account History is read with the account.
        /// </summary>
        public List<CRM.RecordHistory.RecordHistoryResult>? HistoryItems { get; set; }
        /// <summary>The account's Updates feed (posts with their comments), newest first. GetById only.</summary>
        public List<CRM.AccountFeed.AccountFeedItem>? UpdateItems { get; set; }
    }


    public record AccountTypeRes
    {

     
        public string? Code { get; set; }=string.Empty; 
        public string? Description { get; set; }    =string.Empty;
 
    }


    public record Sectorres  
    {
 

        public string? Code { get; set; } = string.Empty;

        public string? Description { get; set; } = string.Empty;

       
    
    }

    public record AccountClassificationRes
    {
        public string? Code { get; set; } = string.Empty;
        public string? Description { get; set; } = string.Empty;
    }
    public record AccountLifecycleStatusRes
    {
        public string? Code { get; set; } = string.Empty;
        public string? Description { get; set; } = string.Empty;
    }
    public record IndustryRes
    {
        public string? Code { get; set; } = string.Empty;
        public string? Description { get; set; } = string.Empty;
    }
    public record CityRespons  
    {

       

        public string? Code { get; set; }= string.Empty;    

        public string? Description { get; set; } = string.Empty;

        public string? ArabicDescription { get; set; } = string.Empty;
    
    
    }


    }


  
