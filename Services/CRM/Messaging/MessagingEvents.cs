using BuildingBlocks.Core.Event;

namespace CRM.Messaging;

/// <summary>
/// Asks for an email to be sent. Raised on an aggregate; after save the event mapper turns it into
/// <see cref="RequestForSendMailCreatedIntegrationEvent"/>, which goes to the integration event publisher
/// (logged and dropped until a mail transport is configured).
/// </summary>
public record RequestForSendMailCreatedDomainEvent : IDomainEvent
{
    /// <summary>Which mail configuration (sender account) to use; null for the default.</summary>
    public Guid? ConfigId { get; init; }

    public string? ToName { get; init; }

    public string? ToAddress { get; init; }

    public List<string>? CcRecipients { get; init; }

    public List<string>? BccRecipients { get; init; }

    /// <summary>A mail template to render instead of <see cref="Content"/>; null for none.</summary>
    public string? TempletId { get; init; }

    public string? Subject { get; init; }

    /// <summary>The HTML body.</summary>
    public string? Content { get; init; }

    /// <summary>Values for the template's placeholders.</summary>
    public Dictionary<string, string>? dynamicData { get; init; }

    public List<string>? Attachments { get; init; }
}

/// <summary>The outgoing form of <see cref="RequestForSendMailCreatedDomainEvent"/>.</summary>
public record RequestForSendMailCreatedIntegrationEvent(
    Guid? ConfigId,
    string? ToName,
    string? ToAddress,
    List<string>? CcRecipients,
    List<string>? BccRecipients,
    string? TempletId,
    string? Subject,
    string? Content,
    Dictionary<string, string>? DynamicData,
    List<string>? Attachments) : IIntegrationEvent;

/// <summary>
/// Asks for an in-app notification. <paramref name="GroupId"/> addresses the recipients ("private:{userId}" for one user).
/// After save it becomes <see cref="RequestForNotificationCreatedIntegrationEvent"/>.
/// </summary>
public record RequestForNotificationCreatedDomainEvent(
    string GroupId,
    string Title,
    string Details,
    Dictionary<string, string>? CustomFields) : IDomainEvent
{
    public List<string>? Actions { get; init; }

    public string? CategoryId { get; init; }

    public int? Priority { get; init; }

    /// <summary>Which part of the product the notification belongs to, for example "CRM".</summary>
    public string? NotificationArea { get; init; }

    public bool IsSeen { get; init; }
}

/// <summary>The outgoing form of <see cref="RequestForNotificationCreatedDomainEvent"/>.</summary>
public record RequestForNotificationCreatedIntegrationEvent(
    string GroupId,
    string Title,
    string Details,
    Dictionary<string, string>? CustomFields) : IIntegrationEvent
{
    public List<string>? Actions { get; init; }

    public string? CategoryId { get; init; }

    public int? Priority { get; init; }

    public string? NotificationArea { get; init; }

    public bool IsSeen { get; init; }
}
