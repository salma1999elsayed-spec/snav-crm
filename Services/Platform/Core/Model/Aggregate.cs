using BuildingBlocks.Core.Event;

namespace BuildingBlocks.Core.Model;

/// <summary>Non-generic view of an aggregate's pending domain events, for the DbContext and dispatcher.</summary>
public interface IHasDomainEvents
{
    IReadOnlyCollection<IDomainEvent> GetDomainEvents();

    void ClearDomainEvents();
}

/// <summary>
/// Base for persisted entities: identity, tenant and audit columns, plus domain events raised while handling a command.
/// The audit columns are stamped on save when the handler has not set them.
/// </summary>
public abstract record Aggregate<TId> : IHasDomainEvents
{
    private readonly List<IDomainEvent> _domainEvents = new();

    public TId Id { get; set; } = default!;

    public string TenantId { get; set; } = string.Empty;

    public DateTime CreatedAt { get; set; }

    public string CreatedBy { get; set; } = string.Empty;

    public DateTime? LastModified { get; set; }

    public string? LastModifiedBy { get; set; }

    public void AddDomainEvent(IDomainEvent domainEvent)
    {
        ArgumentNullException.ThrowIfNull(domainEvent);
        _domainEvents.Add(domainEvent);
    }

    public IReadOnlyCollection<IDomainEvent> GetDomainEvents() => _domainEvents.AsReadOnly();

    public void ClearDomainEvents() => _domainEvents.Clear();

    // Record equality would otherwise include the pending-events list; two copies of the same row are equal
    // whether or not one of them has raised an event.
    public virtual bool Equals(Aggregate<TId>? other) =>
        other is not null
        && EqualityContract == other.EqualityContract
        && EqualityComparer<TId>.Default.Equals(Id, other.Id)
        && TenantId == other.TenantId
        && CreatedAt == other.CreatedAt
        && CreatedBy == other.CreatedBy
        && LastModified == other.LastModified
        && LastModifiedBy == other.LastModifiedBy;

    public override int GetHashCode() =>
        HashCode.Combine(EqualityContract, Id, TenantId, CreatedAt, CreatedBy, LastModified, LastModifiedBy);
}
