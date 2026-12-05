


using CRM.CRMConfig;

namespace CRM.Sector.Features
{
    using CRM.Models;

    public record SectorResult : HasDocCode<Sector>
    {
        public string Id { get; set; }
        public string? Code { get; set; }
        public string? Description { get; set; }
        public string? ArabicDescription { get; set; }
        
        




    }
}
