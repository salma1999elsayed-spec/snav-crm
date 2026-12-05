using App.Grpc.Protobuf.Common.v1.DTO;

namespace CRM.Shared
{
    /// <summary>
    /// The page a GetPage request asks for, held to the server's limits as the account list holds it: too small
    /// (or none) gives the default size, too large gives the most the server serves; page 1 when none is asked.
    /// </summary>
    public static class ListPaging
    {
        public static (int PageIndex, int PageSize) Resolve(ISettings settings, CommonGetPageReqDto? request)
        {
            var requestedSize = request?.PageSize ?? 0;
            var requestedIndex = request?.PageIndex ?? 0;
            var pageSize = requestedSize <= settings.MinPageSize ? settings.DefaultPageSize : Math.Min(requestedSize, settings.MaxPageSize);
            return (requestedIndex > 0 ? requestedIndex : 1, pageSize);
        }

        public static CommonPageInfoResDto PageInfo(int pageIndex, int pageSize, int totalItems) => new()
        {
            PageIndex = pageIndex,
            PageSize = pageSize,
            TotalItems = totalItems,
            TotalPages = (int)Math.Ceiling((decimal)totalItems / pageSize),
        };
    }
}
