// CRM/Order/OrderContractRules.cs
using CRM.Data;

namespace CRM.Order
{
    /// <summary>
    /// When an order may be placed under a contract, as in a standard CRM: the contract is
    /// Activated, belongs to the order's account, and its term covers the order date.
    /// </summary>
    public static class OrderContractRules
    {
        public static async System.Threading.Tasks.Task EnsureUsableAsync(ApplicationDbContext context, Guid contractId, Guid accountId, DateTime? orderDate, CancellationToken cancellationToken)
        {
            var contract = await context.Set<CRM.Models.Contract>().FindAsync(new object[] { contractId }, cancellationToken);
            if (contract is null)
                throw new BuildingBlocks.Exceptions.ConflictException($"There is NO Contract with this Id ({contractId})");
            if (contract.Status != "Activated")
                throw new BuildingBlocks.Exceptions.ServiceDomainException("Cannot place an Order under a Contract that is not Activated.");
            if (contract.AccountId != accountId)
                throw new BuildingBlocks.Exceptions.ServiceDomainException("The Contract belongs to a different Account than the Order.");
            var orderDay = (orderDate ?? DateTime.UtcNow).Date;
            if (contract.StartDate.HasValue && orderDay < contract.StartDate.Value.Date)
                throw new BuildingBlocks.Exceptions.ServiceDomainException("The Order date is before the Contract starts.");
            if (contract.EndDate.HasValue && orderDay > contract.EndDate.Value.Date)
                throw new BuildingBlocks.Exceptions.ServiceDomainException("The Order date is after the Contract ends.");
        }
    }
}
