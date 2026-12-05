


using CRM.CRMConfig;

namespace CRM.AccountType.Features
{
    using CRM.Models;

    public record AccountTypeResult : HasDocCode<AccountType>
    {
        public string Id { get; set; }
        public string? Code { get; set; }
        public string? Description { get; set; }
        public string? ArabicDescription { get; set; }
        
        




    }
}
