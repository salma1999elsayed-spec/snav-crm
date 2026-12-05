namespace CRM.LeadsSource
{
    public record LeadSourceResult
    {
        public string Id { get; init; }

        public string? Code { get; set; }

        public string? Description { get; set; }

        public string? ArabicDescription { get; set; }
    }
}
