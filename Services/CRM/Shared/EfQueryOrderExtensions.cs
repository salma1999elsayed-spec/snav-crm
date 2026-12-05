using App.Grpc.Protobuf.Common.v1.DTO;
using BuildingBlocks.Core.Model;

// Kept in the BuildingBlocks namespace the record lists already import. It lived in the CRM's own copy of
// BuildingBlocks; the ERP BuildingBlocks the CRM now builds on do not have it.
namespace BuildingBlocks.ServiceContracts.EfHelpers
{
    public static class EfQueryOrderExtensions
    {
        /// <summary>
        /// The orders asked for, or the newest records first when none were. Without an order the
        /// database returns a page in whatever order it reads the rows, so a list showed records
        /// created minutes apart in no particular order, and a new one anywhere but at the top.
        /// For record lists (leads, contacts, tasks...), not lookups, whose order is their own.
        /// </summary>
        public static IQueryable<TSource> ApplyOrdersOrNewest<TSource, TId>(this IQueryable<TSource> source, IDictionary<string, CommonPropOrderValue> orders, ILogger logger)
            where TSource : Aggregate<TId>
            => orders is { Count: > 0 } ? source.ApplyOrders<TSource, TId>(orders, logger) : source.OrderByDescending(x => x.CreatedAt);
    }
}
