using Google.Protobuf.WellKnownTypes;

namespace BuildingBlocks.UtilsExtensions;

public static class ProtobufDataTypesExtensions
{
    /// <summary>
    /// A protobuf Timestamp for a date read from the database. SQL Server keeps no kind, so EF returns
    /// <see cref="DateTimeKind.Unspecified"/>; the CRM stores UTC, so an unspecified value is taken as UTC
    /// (Timestamp.FromDateTime rejects anything that is not UTC). A local value is converted to UTC.
    /// </summary>
    public static Timestamp ToProtobufTimestampForceUtc(this DateTime dateTime)
    {
        var utc = dateTime.Kind switch
        {
            DateTimeKind.Utc => dateTime,
            DateTimeKind.Local => dateTime.ToUniversalTime(),
            _ => DateTime.SpecifyKind(dateTime, DateTimeKind.Utc),
        };
        return Timestamp.FromDateTime(utc);
    }
}
