namespace BuildingBlocks.Core.Event;

/// <summary>Something that happened inside this service, raised by an aggregate and dispatched after save.</summary>
public interface IDomainEvent
{
}

/// <summary>Marks a command that may also be produced from an event (see <see cref="BuildingBlocks.Core.IEventMapper"/>).</summary>
public interface IInternalCommand
{
}

/// <summary>An event meant for other services. Transport is not decided yet; see <see cref="BuildingBlocks.Core.IIntegrationEventPublisher"/>.</summary>
public interface IIntegrationEvent
{
}
