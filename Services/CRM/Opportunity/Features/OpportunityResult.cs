


using CRM.CRMConfig;

namespace CRM.Opportunity.Features
{
    using BuildingBlocks.Core.Model;
    using CRM.Models;

    public record OpportunityResult : HasDocCode<Opportunity>
    {


        public string Id { get; set; }
        public string? Code { get; set; }

        public string? Description { get; set; }

        public string? ArabicDescription { get; set; }

        public DateTime? ExpectedCloseDate { get; set; }

        public string? Note { get; set; }

        public string? SectorId { get; set; }

        public string? AssignTo { get; set; }

        public string? CurrencyId { get; set; }

        public string? AccountId { get; set; }

        public string? OpportunityStageId { get; set; }

        public string? OpportunityTypeId { get; set; }

        public string? ClosedLostCase { get; set; }
        public string? OpportunityState { get; set; }

        public decimal? Amount { get; set; }
        public int? Probability { get; set; }
        /// <summary>The user who created the opportunity (their id).</summary>
        public string? CreatedBy { get; set; }
        public string? ForecastCategory { get; set; }
        public string? LeadSource { get; set; }
        /// <summary>The price book the deal sells from; sent as OpportunityResponse.PriceBookId.</summary>
        public string? PriceBookId { get; set; }
        public string? PrimaryCampaignId { get; set; }
        /// <summary>The channel the deal came in on (CRM.Shared.SourceChannels).</summary>
        public string? SourceChannel { get; set; }
        public string? NextStep { get; set; }
        /// <summary>The deal's contact roles (GetById only); sent as OpportunityResponse.ContactRoles.</summary>
        public List<CRM.Opportunity.OpportunityContactRoleView>? ContactRoleItems { get; set; }
        public string? Name { get; set; }
        public DateTime? ClosedDate { get; set; }



        public virtual Accountressss? Account { get; set; }

        public virtual Usereress? AssignToNavigation { get; set; }

        public virtual OpportunityTyperes? OpportunityType { get; set; }
        public virtual Sectorss? Sector { get; set; }
        public virtual OpportunityStagess? OpportunityStage { get; set; }


        public DateTime? CreatedAt { get; set; }


    }


    public record Sectorss
    {

        public string? Code { get; set; }

        public string? Description { get; set; }

        public string? ArabicDescription { get; set; }

    }
    public record OpportunityStagess
    {

        public string? Code { get; set; }

        public string? Description { get; set; }

        public string? ArabicDescription { get; set; }

    }
    public record OpportunityTyperes 
    {

        //public string Id { get; set; }

        public string? Code { get; set; }

        public string? Description { get; set; }

        public string? ArabicDescription { get; set; }
    
    }

        public record Accountressss
    {

        //[Key]

        //public string Id { get; set; }

        public string? Code { get; set; }
        public string? Description { get; set; }
        public string? ArabicDescription { get; set; }
    
    
    }





    public record Usereress 
    {
        //public string Id { get; set; }

        public string? FullName { get; set; }
    
    
    }





    }
