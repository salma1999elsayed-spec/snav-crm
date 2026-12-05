using FluentValidation.Results;
using MediatR;
using Microsoft.AspNetCore.Mvc;
using Microsoft.AspNetCore.Mvc.ModelBinding;
using Microsoft.Extensions.DependencyInjection;
using Microsoft.Extensions.Logging;

namespace BuildingBlocks.Web;

/// <summary>Base for endpoints: a logger and the mediator.</summary>
public abstract class ServiceControllerBase : ControllerBase
{
    protected readonly ILogger _logger;
    private IMediator? _mediator;

    protected ServiceControllerBase(ILogger logger) => _logger = logger;

    protected IMediator Mediator => _mediator ??= HttpContext.RequestServices.GetRequiredService<IMediator>();
}

public static class ValidationResultExtensions
{
    /// <summary>Copies FluentValidation failures into MVC model state, keyed by property name.</summary>
    public static void AddToModelState(this ValidationResult result, ModelStateDictionary modelState)
    {
        ArgumentNullException.ThrowIfNull(result);
        ArgumentNullException.ThrowIfNull(modelState);
        foreach (var error in result.Errors)
        {
            modelState.AddModelError(error.PropertyName, error.ErrorMessage);
        }
    }
}
