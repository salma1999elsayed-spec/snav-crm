using BuildingBlocks.Core;
using BuildingBlocks.Core.CQRS;
using MediatR;
using Microsoft.Extensions.Logging;

namespace BuildingBlocks.EFCore;

/// <summary>
/// Runs each command in one database transaction: the handler, a final save, dispatch of the domain events raised
/// (and of the commands they lead to), then commit. Queries pass straight through. A command sent while a
/// transaction is already open (for example from event dispatch) joins it.
/// </summary>
public sealed class EfTxBehavior<TRequest, TResponse> : IPipelineBehavior<TRequest, TResponse>
    where TRequest : notnull
{
    // Events can lead to commands that raise more events; stop rather than loop forever on a cycle.
    private const int MaxDispatchRounds = 10;

    private readonly IDbContext _db;
    private readonly IEventDispatcher _dispatcher;
    private readonly ILogger<EfTxBehavior<TRequest, TResponse>> _logger;

    public EfTxBehavior(IDbContext db, IEventDispatcher dispatcher, ILogger<EfTxBehavior<TRequest, TResponse>> logger)
    {
        _db = db;
        _dispatcher = dispatcher;
        _logger = logger;
    }

    public async Task<TResponse> Handle(TRequest request, RequestHandlerDelegate<TResponse> next, CancellationToken cancellationToken)
    {
        if (!IsCommand(request) || _db.HasActiveTransaction)
        {
            return await next();
        }

        await _db.BeginTransactionAsync(cancellationToken);
        try
        {
            var response = await next();
            await _db.SaveChangesAsync(cancellationToken);

            for (var round = 0; ; round++)
            {
                var events = _db.TakeDomainEvents();
                if (events.Count == 0)
                {
                    break;
                }

                if (round == MaxDispatchRounds)
                {
                    throw new InvalidOperationException(
                        $"{typeof(TRequest).Name}: domain events still pending after {MaxDispatchRounds} dispatch rounds.");
                }

                await _dispatcher.DispatchAsync(events, cancellationToken);
                await _db.SaveChangesAsync(cancellationToken);
            }

            await _db.CommitTransactionAsync(cancellationToken);
            return response;
        }
        catch (Exception ex)
        {
            _logger.LogDebug(ex, "Rolling back {Request}", typeof(TRequest).Name);
            await _db.RollbackTransactionAsync(CancellationToken.None);
            throw;
        }
    }

    private static bool IsCommand(TRequest request) =>
        request.GetType().GetInterfaces().Any(i => i.IsGenericType && i.GetGenericTypeDefinition() == typeof(ICommand<>));
}
