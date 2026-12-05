using System.Text.Json;

namespace CRM.Ai
{
    /// <summary>
    /// The answers every AI endpoint gives when the provider does not deliver (AI1, AI3): no provider 503
    /// AiNotConfigured, time-out 504 AiTimeout, an answer not in the asked form 502 AiInvalidResponse, any other provider
    /// failure 502 AiUpstreamError. Details are the provider's safe text (no prompt, no key).
    /// </summary>
    public static class AiResults
    {
        public static IResult NotConfigured() => Results.Problem(statusCode: StatusCodes.Status503ServiceUnavailable, title: "AiNotConfigured",
            detail: "AI assistance is not configured for this installation (Ai:Provider).");

        public static IResult Invalid() => Results.Problem(statusCode: StatusCodes.Status502BadGateway, title: "AiInvalidResponse",
            detail: "The AI provider's answer was not in the expected form. Try again.");

        /// <summary>The problem for a failed completion; null when it has an answer.</summary>
        public static IResult? ProblemFor(AiCompletion answer) => answer.Failure switch
        {
            AiFailure.None => null,
            AiFailure.NotConfigured => NotConfigured(),
            AiFailure.Timeout => Results.Problem(statusCode: StatusCodes.Status504GatewayTimeout, title: "AiTimeout", detail: answer.Detail),
            AiFailure.InvalidResponse => Invalid(),
            _ => Results.Problem(statusCode: StatusCodes.Status502BadGateway, title: "AiUpstreamError", detail: answer.Detail),
        };
    }

    /// <summary>Reading a model's JSON answer: strings, string lists, one-line and length-capped text.</summary>
    public static class AiJson
    {
        /// <summary>The strings of an array (or a single string as one item); none when missing or another type.</summary>
        public static IEnumerable<string> Strings(JsonElement json, string name) =>
            !json.TryGetProperty(name, out var value) ? Enumerable.Empty<string>()
            : value.ValueKind == JsonValueKind.Array ? value.EnumerateArray().Where(v => v.ValueKind == JsonValueKind.String).Select(v => v.GetString()!)
            : value.ValueKind == JsonValueKind.String ? new[] { value.GetString()! }
            : Enumerable.Empty<string>();

        public static string? Text(JsonElement json, string name) =>
            json.TryGetProperty(name, out var value) && value.ValueKind == JsonValueKind.String ? value.GetString() : null;

        /// <summary>Whitespace runs as one space, a leading bullet mark dropped.</summary>
        public static string OneLine(string text) =>
            string.Join(' ', text.Split((char[]?)null, StringSplitOptions.RemoveEmptyEntries)).TrimStart('-', '*', '•', ' ');

        public static string Clip(string text, int max) => text.Length <= max ? text : text[..(max - 1)].TrimEnd() + "…";
    }
}
