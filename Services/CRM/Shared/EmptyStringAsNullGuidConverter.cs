using System.Text.Json;
using System.Text.Json.Serialization;

namespace CRM.Shared
{
    /// <summary>
    /// An optional id (<c>Guid?</c>) in a JSON body read from <c>""</c> (or blanks) as none, as the old gateway's
    /// String_To_guid_OrNull did: the screens send "" for every id a record does not have (activityId, taskPriorityId,
    /// leadId, ...). Any other text that is not a Guid is still refused (400), and a required <c>Guid</c> is unchanged.
    /// </summary>
    public sealed class EmptyStringAsNullGuidConverter : JsonConverter<Guid?>
    {
        public override Guid? Read(ref Utf8JsonReader reader, Type typeToConvert, JsonSerializerOptions options)
        {
            if (reader.TokenType == JsonTokenType.Null) return null;
            if (reader.TokenType != JsonTokenType.String) throw new JsonException("An id must be text.");
            var text = reader.GetString();
            if (string.IsNullOrWhiteSpace(text)) return null;
            return Guid.TryParse(text, out var id) ? id : throw new JsonException($"\"{text}\" is not an id.");
        }

        public override void Write(Utf8JsonWriter writer, Guid? value, JsonSerializerOptions options)
        {
            if (value.HasValue) writer.WriteStringValue(value.Value);
            else writer.WriteNullValue();
        }
    }
}
