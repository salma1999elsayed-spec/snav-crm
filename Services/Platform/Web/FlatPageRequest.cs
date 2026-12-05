using System.Reflection;
using System.Text;
using System.Text.Json;
using System.Text.Json.Nodes;
using Google.Protobuf;
using Microsoft.AspNetCore.Http;
using Microsoft.AspNetCore.Mvc;
using Microsoft.AspNetCore.Mvc.ModelBinding;
using Microsoft.AspNetCore.Mvc.ModelBinding.Binders;
using Microsoft.Extensions.DependencyInjection;

namespace BuildingBlocks.Web;

/// <summary>
/// Lets a REST body give a query's protobuf page request (its <c>grpcReq</c> property) flat, at the top level:
/// <c>{ "pageIndex": 1, "pageSize": 10, "filters": {...} }</c> as well as <c>{ "grpcReq": { ... } }</c>.
/// </summary>
/// <remarks>
/// Only [FromBody] parameters whose type has a settable <c>grpcReq</c> protobuf message are affected. A body is
/// treated as flat when it is a JSON object without a <c>grpcReq</c> key (any case) and with at least one field of
/// that message (its proto or JSON name, any case). It is then bound as if it had been sent as
/// <c>{ ...the same fields, "grpcReq": { ...the same fields } }</c>, so the query's own top-level properties (such as
/// <c>search</c>) are still filled. Every other body, including <c>{}</c>, an empty or a malformed body, is bound
/// exactly as before, by MVC's own body binder.
/// </remarks>
public static class FlatPageRequestExtensions
{
    public const string WrapperName = "grpcReq";

    /// <summary>Puts the flat-body binder in front of MVC's body binder.</summary>
    public static IServiceCollection AddFlatPageRequests(this IServiceCollection services)
    {
        services.PostConfigure<MvcOptions>(options =>
        {
            var body = options.ModelBinderProviders.OfType<BodyModelBinderProvider>().FirstOrDefault();
            if (body is not null)
            {
                options.ModelBinderProviders.Insert(0, new FlatPageRequestBinderProvider(body));
            }
        });
        return services;
    }
}

internal sealed class FlatPageRequestBinderProvider : IModelBinderProvider
{
    private readonly BodyModelBinderProvider _body;

    public FlatPageRequestBinderProvider(BodyModelBinderProvider body) => _body = body;

    public IModelBinder? GetBinder(ModelBinderProviderContext context)
    {
        if (context.BindingInfo.BindingSource is null || !context.BindingInfo.BindingSource.CanAcceptDataFrom(BindingSource.Body))
        {
            return null;
        }

        var wrapper = context.Metadata.ModelType
            .GetProperties(BindingFlags.Public | BindingFlags.Instance)
            .FirstOrDefault(p => string.Equals(p.Name, FlatPageRequestExtensions.WrapperName, StringComparison.OrdinalIgnoreCase)
                                 && p.CanWrite
                                 && typeof(IMessage).IsAssignableFrom(p.PropertyType)
                                 && p.PropertyType.GetConstructor(Type.EmptyTypes) is not null);
        if (wrapper is null)
        {
            return null;
        }

        var inner = _body.GetBinder(context);
        if (inner is null)
        {
            return null;
        }

        var descriptor = ((IMessage)Activator.CreateInstance(wrapper.PropertyType)!).Descriptor;
        var fields = new HashSet<string>(StringComparer.OrdinalIgnoreCase);
        foreach (var field in descriptor.Fields.InDeclarationOrder())
        {
            fields.Add(field.Name);
            fields.Add(field.JsonName);
        }
        return new FlatPageRequestBinder(inner, fields);
    }
}

internal sealed class FlatPageRequestBinder : IModelBinder
{
    private readonly IModelBinder _inner;
    private readonly HashSet<string> _fields;

    public FlatPageRequestBinder(IModelBinder inner, HashSet<string> fields)
    {
        _inner = inner;
        _fields = fields;
    }

    public async System.Threading.Tasks.Task BindModelAsync(ModelBindingContext bindingContext)
    {
        var request = bindingContext.HttpContext.Request;
        if (request.ContentType?.Contains("json", StringComparison.OrdinalIgnoreCase) == true)
        {
            request.EnableBuffering();
            string text;
            using (var reader = new StreamReader(request.Body, Encoding.UTF8, detectEncodingFromByteOrderMarks: true, leaveOpen: true))
            {
                text = await reader.ReadToEndAsync(bindingContext.HttpContext.RequestAborted);
            }
            request.Body.Position = 0;

            var wrapped = Wrap(text);
            if (wrapped is not null)
            {
                var bytes = Encoding.UTF8.GetBytes(wrapped);
                var body = new MemoryStream(bytes, writable: false);
                bindingContext.HttpContext.Response.RegisterForDispose(body);
                request.Body = body;
                request.ContentLength = bytes.Length;
            }
        }

        await _inner.BindModelAsync(bindingContext);
    }

    /// <summary>The body with its own fields copied under grpcReq when it is flat; null to bind it unchanged.</summary>
    private string? Wrap(string text)
    {
        if (string.IsNullOrWhiteSpace(text))
        {
            return null;
        }

        JsonNode? root;
        try
        {
            root = JsonNode.Parse(text);
        }
        catch (JsonException)
        {
            return null; // the body binder reports it
        }

        if (root is not JsonObject obj
            || obj.Any(p => string.Equals(p.Key, FlatPageRequestExtensions.WrapperName, StringComparison.OrdinalIgnoreCase))
            || !obj.Any(p => _fields.Contains(p.Key)))
        {
            return null;
        }

        var copy = obj.DeepClone();
        obj[FlatPageRequestExtensions.WrapperName] = copy;
        return obj.ToJsonString();
    }
}
