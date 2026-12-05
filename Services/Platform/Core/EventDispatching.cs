using BuildingBlocks.Core.Event;
using MediatR;
using Microsoft.Extensions.Logging;

namespace BuildingBlocks.Core;

/// <summary>Implemented by the service: turns domain and integration events into commands or outgoing events.</summary>
public interface IEventMapper
{
    IIntegrationEvent? MapToIntegrationEvent(IDomainEvent @event);

    IInternalCommand? MapToInternalCommand(IDomainEvent @event);

    IInternalCommand? MapToInternalCommand(IIntegrationEvent @event);
}

public interface IEventDispatcher
{
    Task DispatchAsync(IEnumerable<IDomainEvent> events, CancellationToken cancellationToken = default);
}

/// <summary>Sends integration events to other services.</summary>
public interface IIntegrationEventPublisher
{
    Task PublishAsync(IIntegrationEvent @event, CancellationToken cancellationToken = default);
}

/// <summary>
/// For each domain event: sends the mapped internal command (if any) through MediatR, and hands the mapped
/// integration event (if any) to <see cref="IIntegrationEventPublisher"/>.
/// </summary>
public sealed class EventDispatcher : IEventDispatcher
{
    private readonly IEventMapper _mapper;
    private readonly ISender _sender;
    private readonly IIntegrationEventPublisher _publisher;

    public EventDispatcher(IEventMapper mapper, ISender sender, IIntegrationEventPublisher publisher)
    {
        _mapper = mapper;
        _sender = sender;
        _publisher = publisher;
    }

    public async Task DispatchAsync(IEnumerable<IDomainEvent> events, CancellationToken cancellationToken = default)
    {
        foreach (var domainEvent in events)
        {
            if (_mapper.MapToInternalCommand(domainEvent) is { } command)
            {
                await _sender.Send(command, cancellationToken);
            }

            if (_mapper.MapToIntegrationEvent(domainEvent) is { } integrationEvent)
            {
                await _publisher.PublishAsync(integrationEvent, cancellationToken);
            }
        }
    }
}

/// <summary>Default until an event transport is chosen: logs the event and drops it.</summary>
public sealed class LoggingIntegrationEventPublisher : IIntegrationEventPublisher
{
    private readonly ILogger<LoggingIntegrationEventPublisher> _logger;

    public LoggingIntegrationEventPublisher(ILogger<LoggingIntegrationEventPublisher> logger) => _logger = logger;

    public Task PublishAsync(IIntegrationEvent @event, CancellationToken cancellationToken = default)
    {
        _logger.LogWarning("No event transport configured; dropped integration event {EventType}", @event.GetType().Name);
        return Task.CompletedTask;
    }
}
