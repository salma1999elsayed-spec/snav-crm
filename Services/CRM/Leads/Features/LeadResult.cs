using BuildingBlocks.Core.Model;
using CRM.CRMConfig;
using CRM.Models;

namespace CRM.Models
{
    public record LeadResult : HasDocCode<Lead>
    {
        public string Id { get; init; } = string.Empty;
        public string? Code { get; init; }
        public string? Description { get; init; }
        public string? ArabicDescription { get; init; }
        public decimal? Amount { get; init; }
        public DateTime? ExpectedCloseDate { get; init; }
        public string? Note { get; init; }
        public string? LeadSourceId { get; init; }
        /// <summary>The Primary Campaign Source.</summary>
        public string? PrimaryCampaignId { get; init; }
        /// <summary>The channel the lead came in on (CRM.Shared.SourceChannels).</summary>
        public string? SourceChannel { get; init; }
        public string? LeadStateId { get; init; }
        public string? CurrencyId { get; init; }
        public string? AccountId { get; init; }
        public string? LeadTypeId { get; init; }
        public string? AssignTo { get; init; }
        public string? Salutation { get; init; }
        public string? FirstName { get; init; }
        public string? LastName { get; init; }
        public string? Company { get; init; }
        public string? Title { get; init; }
        public string? Website { get; init; }
        public string? Street { get; init; }
        public string? City { get; init; }
        public string? StateProvince { get; init; }
        public string? Country { get; init; }
        public string? ZipPostalCode { get; init; }
        // Segment
        public string? Industry { get; init; }
        public string? QueueId { get; init; }
        public int? NumberOfEmployees { get; init; }
        public decimal? AnnualRevenue { get; init; }
        // Settings
        public bool EmailOptOut { get; init; }
        public bool IsConverted { get; init; }
        // Get in Touch
        public string? Phone { get; init; }
        public string? Email { get; init; }

        /// <summary>
        /// When the lead was created. The column is on the Lead table and CreateLead fills it, but
        /// this DTO did not carry it, so the list had no age to show and filled in today's date
        /// instead — every lead read "0d" however old it was. OpportunityResult already returns it.
        /// </summary>
        public DateTime? CreatedAt { get; init; }
        /// <summary>The user who created the lead (their id); the History panel read "Unknown" without it.</summary>
        public string? CreatedBy { get; init; }

        public virtual AccountRes? Account { get; init; }
        public virtual LeadSourceRes? LeadSource { get; init; }
        public virtual LeadTypeRes? LeadType { get; init; }
        public virtual LeadStateRes? LeadState { get; init; }
    }

    public record AccountRes
    {
        public string? Id { get; set; }
        public string? Code { get; set; }
        public string? Description { get; set; }
        public string? ArabicDescription { get; set; }
    }

    public record LeadSourceRes
    {
        public string? Code { get; set; }
        public string? Description { get; set; }
        public string? ArabicDescription { get; set; }
    }

    public record LeadStateRes
    {
        public string? Code { get; set; }
        public string? Description { get; set; }
        public string? ArabicDescription { get; set; }
    }

    public record LeadTypeRes 
    {
        public string? Code { get; set; }
        public string? Description { get; set; }
        public string? ArabicDescription { get; set; }
    }
}
