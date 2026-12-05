using System.Net;

namespace BuildingBlocks.Exceptions;

/// <summary>An exception that maps to an HTTP status and may carry per-field errors.</summary>
public abstract class CustomException : Exception
{
    protected CustomException(string message, HttpStatusCode statusCode, Exception? innerException = null)
        : base(message, innerException)
    {
        StatusCode = statusCode;
    }

    public HttpStatusCode StatusCode { get; }

    /// <summary>Field (or topic) name to messages. Returned to the caller as the "errors" extension.</summary>
    public IDictionary<string, string[]>? Errors { get; set; }
}

public class ValidationException : CustomException
{
    public ValidationException(string message) : base(message, HttpStatusCode.BadRequest) { }
}

public class BadRequestException : CustomException
{
    public BadRequestException(string message) : base(message, HttpStatusCode.BadRequest) { }
}

public class AppException : CustomException
{
    public AppException(string message) : base(message, HttpStatusCode.BadRequest) { }
}

public class NotFoundException : CustomException
{
    public NotFoundException(string message) : base(message, HttpStatusCode.NotFound) { }
}

public class ConflictException : CustomException
{
    public ConflictException(string message) : base(message, HttpStatusCode.Conflict) { }
}

/// <summary>The caller is known but may not do this. Maps to 403 (gRPC PermissionDenied).</summary>
public class CustomForbiddenException : CustomException
{
    public CustomForbiddenException(string message) : base(message, HttpStatusCode.Forbidden) { }
}

/// <summary>The caller is not authenticated (no or invalid credentials). Maps to 401 (gRPC Unauthenticated).</summary>
public class UnauthorizedException : CustomException
{
    public UnauthorizedException(string message) : base(message, HttpStatusCode.Unauthorized) { }
}

public class InternalServerException : CustomException
{
    public InternalServerException(string message) : base(message, HttpStatusCode.InternalServerError) { }
}

/// <summary>
/// A business-rule violation raised by the domain (for example "already exists"). Maps to 400. Thrown directly
/// and also used as a base class.
/// </summary>
public class ServiceDomainException : Exception
{
    public ServiceDomainException(string message) : base(message) { }

    public ServiceDomainException(string message, Exception innerException) : base(message, innerException) { }
}
