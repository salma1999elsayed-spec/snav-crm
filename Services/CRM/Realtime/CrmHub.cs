using BuildingBlocks.Tenancy;
using BuildingBlocks.Web;
using CRM.Auth;
using CRM.Conversations;
using Microsoft.AspNetCore.Authentication.JwtBearer;
using Microsoft.AspNetCore.SignalR;

namespace CRM.Realtime
{
    /// <summary>
    /// <c>/hubs/crm?tenant={tenantId}</c>: hints that something changed, for staff screens to reload what they show.
    /// Staff tokens only (<see cref="AuthPolicies.Staff"/>: no token 401; portal tokens and API keys 403); the token's
    /// "tid" must be the <c>tenant</c> query value and that workspace active (<see cref="CrmHubGate"/>). A browser
    /// sends the token as <c>access_token</c> in the query string, accepted on this path only. A connection joins
    /// <c>tenant:{tid}</c> and <c>user:{sub}</c> and closes when its token expires (the client reconnects with a fresh
    /// one). Clients cannot call anything; they only listen (<see cref="CrmHubEvents"/>).
    /// </summary>
    public sealed class CrmHub : Hub
    {
        public const string Path = "/hubs/crm";

        public static string TenantGroup(string tenantId) => $"tenant:{tenantId.Trim().ToLowerInvariant()}";

        public static string UserGroup(string userId) => $"user:{userId.Trim().ToLowerInvariant()}";

        public override async System.Threading.Tasks.Task OnConnectedAsync()
        {
            var tenantId = Context.User?.FindFirst(AppClaims.TenantId)?.Value;
            var userId = Context.User?.FindFirst(AppClaims.Subject)?.Value;
            if (string.IsNullOrWhiteSpace(tenantId) || string.IsNullOrWhiteSpace(userId))
            {
                Context.Abort(); // the gate lets no such token through; never join a group without both
                return;
            }
            await Groups.AddToGroupAsync(Context.ConnectionId, TenantGroup(tenantId));
            await Groups.AddToGroupAsync(Context.ConnectionId, UserGroup(userId));
            await base.OnConnectedAsync();
        }
    }

    /// <summary>The events the hub sends. Every payload is ids, a reason or status, and a time: never message text.</summary>
    public static class CrmHubEvents
    {
        /// <summary>{ conversationId, reason, at }: to the workspace. Reasons: <see cref="ConversationReasons"/>.</summary>
        public const string ConversationUpdated = "conversationUpdated";

        /// <summary>{ conversationId, messageId, direction, at }: to the workspace.</summary>
        public const string MessageCreated = "messageCreated";

        /// <summary>{ conversationId, messageId, deliveryStatus, at }: to the workspace.</summary>
        public const string MessageStatusChanged = "messageStatusChanged";

        /// <summary>{ notificationId, targetEntityName, targetEntityId, at }: to the user it is for.</summary>
        public const string NotificationCreated = "notificationCreated";
    }

    public static class ConversationReasons
    {
        public const string Created = "created";
        public const string Message = "message";
        public const string Assigned = "assigned";
        public const string Status = "status";
        public const string Read = "read";
        public const string Linked = "linked";
        public const string SlaBreached = "slaBreached";
    }

    public sealed record ConversationUpdatedHint(Guid ConversationId, string Reason, DateTime At);

    public sealed record MessageCreatedHint(Guid ConversationId, Guid MessageId, string Direction, DateTime At);

    public sealed record MessageStatusChangedHint(Guid ConversationId, Guid MessageId, string DeliveryStatus, DateTime At);

    public sealed record NotificationCreatedHint(Guid NotificationId, string? TargetEntityName, Guid? TargetEntityId, DateTime At);

    /// <summary>
    /// Sends hints to hub clients. Conversation and message hints go to the whole workspace (they carry only ids: what a
    /// user may see is decided when the screen reloads, by the API); notification hints to their user. Sending never
    /// fails the change that caused it: a hint that cannot be sent is logged and dropped (screens also poll).
    /// </summary>
    public interface ICrmRealtime
    {
        System.Threading.Tasks.Task ConversationUpdatedAsync(string tenantId, Guid conversationId, string reason);

        System.Threading.Tasks.Task MessageCreatedAsync(string tenantId, Guid conversationId, Guid messageId, MessageDirection direction);

        System.Threading.Tasks.Task MessageStatusChangedAsync(string tenantId, Guid conversationId, Guid messageId, MessageDeliveryStatus status);

        System.Threading.Tasks.Task NotificationCreatedAsync(string userId, Guid notificationId, string? targetEntityName, Guid? targetEntityId);
    }

    public sealed class CrmRealtime : ICrmRealtime
    {
        private readonly IHubContext<CrmHub> _hub;
        private readonly ILogger<CrmRealtime> _logger;

        public CrmRealtime(IHubContext<CrmHub> hub, ILogger<CrmRealtime> logger)
        {
            _hub = hub;
            _logger = logger;
        }

        public System.Threading.Tasks.Task ConversationUpdatedAsync(string tenantId, Guid conversationId, string reason) =>
            SendAsync(CrmHub.TenantGroup(tenantId), CrmHubEvents.ConversationUpdated, new ConversationUpdatedHint(conversationId, reason, DateTime.UtcNow));

        public System.Threading.Tasks.Task MessageCreatedAsync(string tenantId, Guid conversationId, Guid messageId, MessageDirection direction) =>
            SendAsync(CrmHub.TenantGroup(tenantId), CrmHubEvents.MessageCreated,
                new MessageCreatedHint(conversationId, messageId, direction.ToString(), DateTime.UtcNow));

        public System.Threading.Tasks.Task MessageStatusChangedAsync(string tenantId, Guid conversationId, Guid messageId, MessageDeliveryStatus status) =>
            SendAsync(CrmHub.TenantGroup(tenantId), CrmHubEvents.MessageStatusChanged,
                new MessageStatusChangedHint(conversationId, messageId, status.ToString(), DateTime.UtcNow));

        public System.Threading.Tasks.Task NotificationCreatedAsync(string userId, Guid notificationId, string? targetEntityName, Guid? targetEntityId) =>
            SendAsync(CrmHub.UserGroup(userId), CrmHubEvents.NotificationCreated,
                new NotificationCreatedHint(notificationId, targetEntityName, targetEntityId, DateTime.UtcNow));

        private async System.Threading.Tasks.Task SendAsync(string group, string method, object hint)
        {
            if (group.EndsWith(':')) return; // no tenant or user
            try
            {
                await _hub.Clients.Group(group).SendAsync(method, hint);
            }
            catch (Exception ex)
            {
                _logger.LogWarning(ex, "Realtime: {Method} to {Group} not sent", method, group);
            }
        }
    }

    /// <summary>
    /// Every request to <see cref="CrmHub.Path"/> (negotiate and connection), after authorization: the <c>tenant</c>
    /// query value is required (400 TenantRequired), must be the token's "tid" (403 TenantMismatch) and an active
    /// workspace (403 TenantInactive; unknown: 400).
    /// </summary>
    public sealed class CrmHubGate
    {
        public const string TenantQuery = "tenant";

        private readonly RequestDelegate _next;

        public CrmHubGate(RequestDelegate next) => _next = next;

        public async System.Threading.Tasks.Task InvokeAsync(HttpContext context, ITenantRegistry tenants)
        {
            if (!context.Request.Path.StartsWithSegments(CrmHub.Path, StringComparison.OrdinalIgnoreCase)
                || context.User.Identity?.IsAuthenticated != true)
            {
                await _next(context); // not the hub, or not signed in (authorization has answered that already)
                return;
            }

            var tenantId = context.Request.Query[TenantQuery].ToString().Trim();
            var tokenTenant = context.User.FindFirst(AppClaims.TenantId)?.Value?.Trim();
            IResult? problem = null;
            if (tenantId.Length == 0)
            {
                problem = Problem(StatusCodes.Status400BadRequest, "TenantRequired", $"The '{TenantQuery}' query value is required.");
            }
            else if (!string.Equals(tenantId, tokenTenant, StringComparison.OrdinalIgnoreCase))
            {
                problem = Problem(StatusCodes.Status403Forbidden, "TenantMismatch", $"The access token is not valid for tenant '{tenantId}'.");
            }
            else if (await tenants.FindAsync(tenantId, context.RequestAborted) is not { } tenant)
            {
                problem = Problem(StatusCodes.Status400BadRequest, "TenantRequired", $"Unknown tenant '{tenantId}'.");
            }
            else if (!tenant.IsActive)
            {
                problem = Problem(StatusCodes.Status403Forbidden, "TenantInactive", $"Tenant '{tenantId}' is not active.");
            }

            if (problem is not null)
            {
                await problem.ExecuteAsync(context);
                return;
            }
            await _next(context);
        }

        private static IResult Problem(int status, string title, string detail) => Results.Problem(statusCode: status, title: title, detail: detail);
    }

    public static class CrmRealtimeExtensions
    {
        public const string AccessTokenQuery = "access_token";

        /// <summary>
        /// SignalR, the hint publisher, and the bearer token from <c>access_token</c> in the query string on
        /// <see cref="CrmHub.Path"/> only (browsers cannot send headers with WebSockets or server-sent events). A request
        /// with an Authorization header keeps it; everywhere else the query string is never read for a token.
        /// </summary>
        public static IServiceCollection AddCrmRealtime(this IServiceCollection services)
        {
            services.AddSignalR();
            services.AddSingleton<ICrmRealtime, CrmRealtime>();
            services.PostConfigure<JwtBearerOptions>(JwtBearerDefaults.AuthenticationScheme, options =>
            {
                var previous = options.Events?.OnMessageReceived;
                options.Events ??= new JwtBearerEvents();
                options.Events.OnMessageReceived = async context =>
                {
                    if (previous is not null) await previous(context);
                    var request = context.Request;
                    if (string.IsNullOrEmpty(context.Token)
                        && string.IsNullOrEmpty(request.Headers.Authorization.ToString())
                        && request.Path.StartsWithSegments(CrmHub.Path, StringComparison.OrdinalIgnoreCase)
                        && request.Query[AccessTokenQuery].ToString() is { Length: > 0 } token)
                    {
                        context.Token = token;
                    }
                };
            });
            return services;
        }

        /// <summary>The hub (staff policy; connections close when their token expires) and its tenant gate.</summary>
        public static void MapCrmRealtime(this WebApplication app)
        {
            app.UseMiddleware<CrmHubGate>();
            app.MapHub<CrmHub>(CrmHub.Path, options => options.CloseOnAuthenticationExpiration = true)
                .RequireAuthorization(AuthPolicies.Staff);
        }
    }
}
