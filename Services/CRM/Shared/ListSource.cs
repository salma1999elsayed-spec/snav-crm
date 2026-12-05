using App.Grpc.Protobuf.Common.v1.DTO;
using Google.Protobuf.Collections;

namespace CRM.Shared;

/// <summary>
/// The "Source" list filter frontends may still send (it once picked CRM or ERP data). It is not a field, so
/// list queries drop it before applying the field filters; every list now comes from the CRM database.
/// </summary>
public static class ListSource
{
    public const string Filter = "Source";

    /// <summary>The field filters without <see cref="Filter"/>.</summary>
    public static MapField<string, CommonPropFilterItemDto> WithoutSource(MapField<string, CommonPropFilterItemDto>? filters)
    {
        var rest = new MapField<string, CommonPropFilterItemDto>();
        foreach (var (key, value) in filters ?? new MapField<string, CommonPropFilterItemDto>())
        {
            if (!string.Equals(key, Filter, StringComparison.OrdinalIgnoreCase))
            {
                rest.Add(key, value);
            }
        }

        return rest;
    }
}
