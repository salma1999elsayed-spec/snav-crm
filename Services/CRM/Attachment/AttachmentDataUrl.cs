namespace CRM.Attachment
{
    /// <summary>
    /// A file sent as a data: URL (data:[type][;base64],...) in an attachment's FileUrl. The gateway
    /// does not bind the bytes field (CreateAttachmentRequest.Content) from JSON, so the browser sends
    /// the file as base64 text in FileUrl, which every client and the gateway carry as a string.
    /// </summary>
    public static class AttachmentDataUrl
    {
        /// <summary>The bytes and media type of a base64 data: URL; false for anything else (a real link).</summary>
        public static bool TryDecode(string? value, out byte[] bytes, out string contentType)
        {
            bytes = Array.Empty<byte>();
            contentType = "";
            if (string.IsNullOrEmpty(value) || !value.StartsWith("data:", StringComparison.OrdinalIgnoreCase)) return false;

            var comma = value.IndexOf(',');
            if (comma < 0) return false;
            var meta = value.Substring(5, comma - 5);
            var parts = meta.Split(';', StringSplitOptions.RemoveEmptyEntries | StringSplitOptions.TrimEntries);
            if (!parts.Any(p => p.Equals("base64", StringComparison.OrdinalIgnoreCase))) return false;

            try
            {
                bytes = Convert.FromBase64String(value.Substring(comma + 1));
            }
            catch (FormatException)
            {
                throw new FluentValidation.ValidationException("The file was not readable (its base64 content is malformed).");
            }
            contentType = parts.FirstOrDefault(p => p.Contains('/')) ?? "application/octet-stream";
            return true;
        }
    }
}
