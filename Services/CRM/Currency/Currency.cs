// CRM/Currency/Models/Currency.cs
using BuildingBlocks.Core.Model;

namespace CRM.Models
{
    public record Currency : Aggregate<Guid>
    {
        public string Code { get; set; }
        /// <summary>Id of the matching record in the ERP; set by the ERP sync.</summary>
        public string? ErpId { get; set; }
        public string Name { get; set; }
        public string? Symbol { get; set; }
        public decimal ExchangeRate { get; set; } = 1;
        public bool IsCorporate { get; set; } = false;
        public bool IsActive { get; set; } = true;

        public Currency(string code, string name, string? symbol, decimal exchangeRate, bool isCorporate, bool isActive)
        {
            Code = code;
            Name = name;
            Symbol = symbol;
            ExchangeRate = exchangeRate;
            IsCorporate = isCorporate;
            IsActive = isActive;
        }
    }
}