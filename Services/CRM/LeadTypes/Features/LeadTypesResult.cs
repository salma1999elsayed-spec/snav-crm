namespace CRM.LeadType
{
    public record LeadTypesResult
    {
        public string Id { get; init; }

        public string? Code { get; set; }

        public string? Description { get; set; }

        public string? ArabicDescription { get; set; }
    }
}
