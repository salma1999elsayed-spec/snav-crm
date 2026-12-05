using CRM.Conversations;

namespace CRM.Shared
{
    /// <summary>
    /// Where a lead or opportunity came from (Lead.SourceChannel, Opportunity.SourceChannel): one of a fixed set of
    /// canonical names, stored as text. The conversation channels (<see cref="ChannelType"/>, same names), Web (the
    /// web-to-lead form), Manual (entered by a user or through the API without a channel) and Unknown (no evidence:
    /// rows from before B1 the backfill could not place). Not the marketing Lead Source lookup, which stays as it is.
    /// </summary>
    public static class SourceChannels
    {
        public const string Unknown = "Unknown";
        public const string Manual = "Manual";
        public const string Web = "Web";
        public const string Sandbox = nameof(ChannelType.Sandbox);
        public const string Email = nameof(ChannelType.Email);
        public const string WhatsApp = nameof(ChannelType.WhatsApp);
        public const string Instagram = nameof(ChannelType.Instagram);
        public const string LinkedIn = nameof(ChannelType.LinkedIn);
        public const string Facebook = nameof(ChannelType.Facebook);
        public const int MaxLength = 20;

        public static readonly IReadOnlyList<string> All = new[] { Unknown, Manual, Web, Sandbox, Email, WhatsApp, Instagram, LinkedIn, Facebook };

        /// <summary>Spellings people send for the same channel, matched without case, spaces, hyphens or underscores.</summary>
        private static readonly IReadOnlyDictionary<string, string> Aliases = new Dictionary<string, string>(StringComparer.OrdinalIgnoreCase)
        {
            ["mail"] = Email,
            ["whats app"] = WhatsApp,
            ["wa"] = WhatsApp,
            ["fb"] = Facebook,
            ["messenger"] = Facebook,
            ["facebookmessenger"] = Facebook,
            ["website"] = Web,
            ["webform"] = Web,
            ["webtolead"] = Web,
        };

        public static string Names => string.Join(", ", All);

        /// <summary>
        /// The canonical name of <paramref name="value"/> ("whatsapp", "E-mail", " web " → WhatsApp, Email, Web). Null
        /// or blank: true with null (not given). Anything else that is not a channel: false.
        /// </summary>
        public static bool TryNormalize(string? value, out string? canonical)
        {
            canonical = null;
            if (string.IsNullOrWhiteSpace(value)) return true;
            var trimmed = value.Trim();
            if (trimmed.Length > 40) return false;
            var key = new string(trimmed.Where(char.IsLetterOrDigit).ToArray());
            canonical = All.FirstOrDefault(n => n.Equals(key, StringComparison.OrdinalIgnoreCase))
                        ?? (Aliases.TryGetValue(trimmed, out var alias) || Aliases.TryGetValue(key, out alias) ? alias : null);
            return canonical is not null;
        }

        public static bool IsValidOrEmpty(string? value) => TryNormalize(value, out _);

        /// <summary>The canonical name, or null when none was given; a value that is not a channel is a 400.</summary>
        public static string? NormalizeOrThrow(string? value) =>
            TryNormalize(value, out var canonical)
                ? canonical
                : throw new BuildingBlocks.Exceptions.ValidationException(ValidationMessage);

        public static string FromChannelType(ChannelType type) => type.ToString();

        public static string ValidationMessage => $"SourceChannel must be one of: {Names}.";

        /// <summary>
        /// What a lead's channel gives the opportunity it converts into: the lead's, unless the deal already has a real
        /// channel of its own (one chosen when it was created); a lead with no known channel changes nothing.
        /// </summary>
        public static string ForConvertedOpportunity(string? opportunityChannel, string? leadChannel) =>
            leadChannel is null or Unknown || (opportunityChannel is not null and not Unknown and not Manual)
                ? opportunityChannel ?? Unknown
                : leadChannel;
    }

    /// <summary>
    /// The best-effort backfill of SourceChannel for rows from before B1 (run by the AddSourceChannel migration; safe to
    /// run again: it only changes rows still Unknown, and only from evidence in the same workspace).
    /// Leads: the channel of the earliest conversation linked to it, else Web when its Lead Source is "Web".
    /// Opportunities: the channel of the lead it was converted from, else of the earliest conversation linked to it,
    /// else Web when its Lead Source text is "Web". Everything else stays Unknown.
    /// </summary>
    public static class SourceChannelBackfill
    {
        public const string Sql = """
            UPDATE l SET l.SourceChannel = x.ChannelType
            FROM [CRM].[Lead] l
            CROSS APPLY (SELECT TOP 1 a.ChannelType FROM [CRM].[Conversation] c
                         JOIN [CRM].[ChannelAccount] a ON a.Id = c.ChannelAccountId AND a.TenantId = c.TenantId
                         WHERE c.LeadId = l.Id AND c.TenantId = l.TenantId ORDER BY c.CreatedAt, c.Id) x
            WHERE l.SourceChannel = 'Unknown' AND x.ChannelType IN ('Sandbox', 'Email', 'WhatsApp', 'Instagram', 'LinkedIn');

            UPDATE l SET l.SourceChannel = 'Web'
            FROM [CRM].[Lead] l
            JOIN [CRM].[LeadSource] s ON s.Id = l.LeadSourceId AND s.TenantId = l.TenantId
            WHERE l.SourceChannel = 'Unknown' AND LTRIM(RTRIM(s.Description)) = 'Web';

            UPDATE o SET o.SourceChannel = l.SourceChannel
            FROM [CRM].[Opportunity] o
            JOIN [CRM].[Lead] l ON l.ConvertedOpportunityId = o.Id AND l.TenantId = o.TenantId
            WHERE o.SourceChannel = 'Unknown' AND l.SourceChannel <> 'Unknown';

            UPDATE o SET o.SourceChannel = x.ChannelType
            FROM [CRM].[Opportunity] o
            CROSS APPLY (SELECT TOP 1 a.ChannelType FROM [CRM].[Conversation] c
                         JOIN [CRM].[ChannelAccount] a ON a.Id = c.ChannelAccountId AND a.TenantId = c.TenantId
                         WHERE c.OpportunityId = o.Id AND c.TenantId = o.TenantId ORDER BY c.CreatedAt, c.Id) x
            WHERE o.SourceChannel = 'Unknown' AND x.ChannelType IN ('Sandbox', 'Email', 'WhatsApp', 'Instagram', 'LinkedIn');

            UPDATE [CRM].[Opportunity] SET SourceChannel = 'Web'
            WHERE SourceChannel = 'Unknown' AND LTRIM(RTRIM(LeadSource)) = 'Web';
            """;
    }
}
