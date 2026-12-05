using MediatR;

namespace BuildingBlocks.Core.CQRS;

/// <summary>A request that changes state. Handled by exactly one <see cref="ICommandHandler{TCommand,TResponse}"/>.</summary>
public interface ICommand<out TResponse> : IRequest<TResponse>
{
}

public interface ICommandHandler<in TCommand, TResponse> : IRequestHandler<TCommand, TResponse>
    where TCommand : ICommand<TResponse>
{
}

/// <summary>A request that only reads. Handled by exactly one <see cref="IQueryHandler{TQuery,TResponse}"/>.</summary>
public interface IQuery<out TResponse> : IRequest<TResponse>
{
}

public interface IQueryHandler<in TQuery, TResponse> : IRequestHandler<TQuery, TResponse>
    where TQuery : IQuery<TResponse>
{
}
