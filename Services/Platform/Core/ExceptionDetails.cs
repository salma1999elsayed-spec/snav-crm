using BuildingBlocks.Exceptions;
using Grpc.Core;
using Microsoft.AspNetCore.Http;
using Microsoft.EntityFrameworkCore;

// Lives in BuildingBlocks.Core (a global using in the CRM) because gRPC servers call it without importing
// BuildingBlocks.Exceptions.
namespace BuildingBlocks.Core;

/// <summary>What a caller is told about a failure: HTTP-style status, a title (the exception type) and the message.</summary>
public sealed record ExceptionDetails(int StatusCode, string Title, string Detail, IDictionary<string, string[]>? Errors);

public static class ExceptionDetailsExtensions
{
    /// <summary>
    /// Maps an exception to <see cref="ExceptionDetails"/>, with the same status codes as the HTTP exception handler.
    /// </summary>
    public static ExceptionDetails GetExceptionDetails(this Exception exception)
    {
        ArgumentNullException.ThrowIfNull(exception);

        var status = exception switch
        {
            CustomException custom => (int)custom.StatusCode,
            ServiceDomainException => StatusCodes.Status400BadRequest,
            DbUpdateConcurrencyException => StatusCodes.Status409Conflict,
            DbUpdateException => StatusCodes.Status500InternalServerError,
            RpcException => StatusCodes.Status400BadRequest,
            _ => StatusCodes.Status500InternalServerError,
        };

        // A plain save failure's own message is generic; the innermost one names the violated constraint.
        var detail = exception is DbUpdateException and not DbUpdateConcurrencyException
            ? exception.GetBaseException().Message
            : exception.Message;

        return new ExceptionDetails(status, exception.GetType().Name, detail, (exception as CustomException)?.Errors);
    }
}
