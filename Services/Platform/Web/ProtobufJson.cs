using System.Text.Json;
using System.Text.Json.Nodes;
using System.Text.Json.Serialization;
using Google.Protobuf;
using Google.Protobuf.Reflection;
using Microsoft.Extensions.DependencyInjection;

namespace BuildingBlocks.Web;

/// <summary>
/// Reads and writes protobuf messages (<see cref="IMessage"/>) in REST bodies with Google.Protobuf's own JSON
/// mapping, wherever they appear: the request itself or a property of it (a query's <c>grpcReq</c>). System.Text.Json
/// on its own cannot fill a message's map and repeated fields (they are get-only), so a list's filters and orders
/// were dropped without a word.
/// </summary>
public static class ProtobufJsonExtensions
{
    /// <summary>Adds the converter to MVC's JSON options (request bodies) and to minimal-API/Results.Json options (responses).</summary>
    public static IServiceCollection AddProtobufJson(this IServiceCollection services)
    {
        services.Configure<Microsoft.AspNetCore.Mvc.JsonOptions>(o => o.JsonSerializerOptions.Converters.Add(new ProtobufJsonConverterFactory()));
        services.Configure<Microsoft.AspNetCore.Http.Json.JsonOptions>(o => o.SerializerOptions.Converters.Add(new ProtobufJsonConverterFactory()));
        return services;
    }
}

public sealed class ProtobufJsonConverterFactory : JsonConverterFactory
{
    // Strict: unknown properties are dropped before parsing (as System.Text.Json ignores them), so what the parser
    // still rejects is a wrong value, such as an operator name that does not exist. With WithIgnoreUnknownFields an
    // unknown enum name would silently become the default (conOp "BOGUS" read as EQ).
    internal static readonly JsonParser Parser = new(JsonParser.Settings.Default);

    // Default values are written (a page's totalItems = 0 is still sent) and enums as numbers, as the clients send them.
    internal static readonly JsonFormatter Formatter = new(JsonFormatter.Settings.Default
        .WithFormatDefaultValues(true)
        .WithFormatEnumsAsIntegers(true));

    public override bool CanConvert(Type typeToConvert) =>
        typeof(IMessage).IsAssignableFrom(typeToConvert) && typeToConvert is { IsAbstract: false, IsInterface: false }
        && typeToConvert.GetConstructor(Type.EmptyTypes) is not null;

    public override JsonConverter CreateConverter(Type typeToConvert, JsonSerializerOptions options) =>
        (JsonConverter)Activator.CreateInstance(typeof(ProtobufJsonConverter<>).MakeGenericType(typeToConvert))!;
}

public sealed class ProtobufJsonConverter<T> : JsonConverter<T> where T : class, IMessage, new()
{
    private static readonly MessageDescriptor Descriptor = new T().Descriptor;

    public override T? Read(ref Utf8JsonReader reader, Type typeToConvert, JsonSerializerOptions options)
    {
        var node = JsonNode.Parse(ref reader);
        if (node is null)
            return null;
        try
        {
            return ProtobufJsonConverterFactory.Parser.Parse<T>(Normalize(node, Descriptor).ToJsonString());
        }
        catch (InvalidProtocolBufferException ex)
        {
            // Surfaces as a 400 model-binding error, like any other malformed body.
            throw new JsonException($"Invalid {Descriptor.Name}: {ex.Message}", ex);
        }
    }

    // Re-written through the writer, not as raw text: JsonFormatter pads its output with spaces, and the response
    // should stay as compact (and as indented, if configured) as the rest of the body.
    public override void Write(Utf8JsonWriter writer, T value, JsonSerializerOptions options)
    {
        using var json = JsonDocument.Parse(ProtobufJsonConverterFactory.Formatter.Format(value));
        json.WriteTo(writer);
    }

    /// <summary>
    /// Property names matched to the message's fields case-insensitively and rewritten to the field's JSON name,
    /// as System.Text.Json matched them (JsonParser matches exactly); properties that are no field are dropped.
    /// Map keys (column names) are kept as sent.
    /// Well-known types (Timestamp, wrappers, Struct...) have their own JSON form and are left as they are.
    /// </summary>
    private static JsonNode Normalize(JsonNode node, MessageDescriptor descriptor)
    {
        if (node is not JsonObject obj || descriptor.FullName.StartsWith("google.protobuf.", StringComparison.Ordinal))
            return node;

        var result = new JsonObject();
        foreach (var (name, value) in obj.ToList())
        {
            obj.Remove(name);
            var field = descriptor.Fields.InDeclarationOrder().FirstOrDefault(f =>
                string.Equals(f.JsonName, name, StringComparison.OrdinalIgnoreCase)
                || string.Equals(f.Name, name, StringComparison.OrdinalIgnoreCase));
            if (field is null)
                continue; // not a field of this message: ignored, as System.Text.Json ignores unknown properties
            result[field.JsonName] = value is null ? null : NormalizeValue(value, field);
        }
        return result;
    }

    private static JsonNode NormalizeValue(JsonNode value, FieldDescriptor field)
    {
        if (field.IsMap)
        {
            var valueField = field.MessageType.FindFieldByNumber(2);
            if (value is JsonObject map && valueField.FieldType == FieldType.Message)
            {
                var copy = new JsonObject();
                foreach (var (key, item) in map.ToList())
                {
                    map.Remove(key);
                    copy[key] = item is null ? null : Normalize(item, valueField.MessageType);
                }
                return copy;
            }
            return value;
        }
        if (field.FieldType != FieldType.Message)
            return value;
        if (field.IsRepeated && value is JsonArray array)
        {
            var copy = new JsonArray();
            foreach (var item in array.ToList())
            {
                array.Remove(item);
                copy.Add(item is null ? null : Normalize(item, field.MessageType));
            }
            return copy;
        }
        return Normalize(value, field.MessageType);
    }
}
