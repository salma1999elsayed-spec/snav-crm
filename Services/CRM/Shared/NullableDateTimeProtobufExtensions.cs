using Google.Protobuf.WellKnownTypes;

namespace BuildingBlocks.UtilsExtensions
{
    public static class NullableDateTimeProtobufExtensions
    {
        public static Timestamp? ToProtobufTimestampForceUtc(this DateTime? dateTime)
        {
            return dateTime.HasValue ? ProtobufDataTypesExtensions.ToProtobufTimestampForceUtc(dateTime.Value) : null;
        }
    }
}
