namespace CRM.CRMConfig
{
    public class PageResponseDto<TItem>
    {
        public List<TItem> Items { get; set; }
        public App.Grpc.Protobuf.Common.v1.DTO.CommonPageInfoResDto PageInfo { get; set; }
    }
}
