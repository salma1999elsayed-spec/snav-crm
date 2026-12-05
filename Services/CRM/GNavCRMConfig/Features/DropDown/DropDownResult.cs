namespace CRM.CRMConfig.Features.DropDown
{
    public record DropDownResult
    {
        public Guid Id { get; set; }
        public string Text { get; set; }
        public string Type { get; set; }
        public bool IsEnabled { get; set; }

    }
}
