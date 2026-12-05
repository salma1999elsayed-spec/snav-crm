using App.Grpc.Protobuf.Common.v1.DTO;
using BuildingBlocks.ServiceContracts.EfHelpers;
using Microsoft.EntityFrameworkCore;

namespace CRM.Shared
{
    /// <summary>The page a GetPage asks for, read from a query that is already searched, filtered and sorted.</summary>
    public static class PagedQuery
    {
        public static async Task<(List<T> Rows, CommonPageInfoResDto PageInfo)> ReadPageAsync<T>(this IQueryable<T> query,
            ISettings settings, CommonGetPageReqDto? request, CancellationToken cancellationToken)
        {
            var (pageIndex, pageSize) = ListPaging.Resolve(settings, request);
            var count = await query.CountAsync(cancellationToken);
            var rows = await query.OrderForPaging().Skip((pageIndex - 1) * pageSize).Take(pageSize).ToListAsync(cancellationToken);
            return (rows, ListPaging.PageInfo(pageIndex, pageSize, count));
        }

        /// <summary>The search text, trimmed; null when there is none.</summary>
        public static string? Search(CommonGetPageReqDto? request)
            => string.IsNullOrWhiteSpace(request?.Search) ? null : request!.Search.Trim();
    }
}
