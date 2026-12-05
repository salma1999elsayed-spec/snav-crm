using CRM.Auth;
using CRM.Data;
using CRM.Shared;
using Microsoft.EntityFrameworkCore;

namespace CRM.Conversations
{
    /// <summary>
    /// The first-response SLA sweep, per tenant (minutely): conversations still waiting for their first reply
    /// (<c>FirstResponseAt</c> null), not closed, not yet breached and past <c>FirstResponseDueAt</c> are marked
    /// <c>IsSlaBreached</c> (audited as a system change) and announced with a CRM.Notification: to the assignee; for an
    /// unassigned conversation to the workspace's admins (CRM.Admin) and managers (users someone reports to). A
    /// conversation is breached once, so it is announced once; a notification already there for it is not repeated.
    /// </summary>
    public sealed class ConversationSlaSweep
    {
        public const int BatchSize = 500;
        public const string NotificationTitle = "Conversation SLA breached";
        public const string TargetEntityName = "Conversation";

        private readonly ApplicationDbContext _db;
        private readonly AuthDbContext _authDb;
        private readonly ILogger<ConversationSlaSweep> _logger;
        private readonly CRM.Realtime.ICrmRealtime _realtime;

        public ConversationSlaSweep(ApplicationDbContext db, AuthDbContext authDb, ILogger<ConversationSlaSweep> logger, CRM.Realtime.ICrmRealtime realtime)
        {
            _db = db;
            _authDb = authDb;
            _logger = logger;
            _realtime = realtime;
        }

        /// <summary>Marks and announces the tenant's newly breached conversations; returns how many.</summary>
        public async System.Threading.Tasks.Task<int> RunAsync(string tenantId, CancellationToken ct)
        {
            var now = DateTime.UtcNow;
            var breached = await _db.Set<Conversation>()
                .Where(c => c.FirstResponseAt == null && !c.IsSlaBreached && c.Status != ConversationStatus.Closed
                            && c.FirstResponseDueAt != null && c.FirstResponseDueAt <= now)
                .OrderBy(c => c.FirstResponseDueAt)
                .Take(BatchSize)
                .ToListAsync(ct);
            if (breached.Count == 0) return 0;

            var ids = breached.Select(c => c.Id).ToList();
            var announced = (await _db.Set<CRM.Models.Notification>().AsNoTracking()
                    .Where(n => n.TargetEntityName == TargetEntityName && n.Title == NotificationTitle && n.TargetEntityId != null && ids.Contains(n.TargetEntityId.Value))
                    .Select(n => n.TargetEntityId!.Value).Distinct().ToListAsync(ct))
                .ToHashSet();
            var accountIds = breached.Select(c => c.ChannelAccountId).Distinct().ToList();
            var channels = await _db.Set<ChannelAccount>().AsNoTracking().Where(a => accountIds.Contains(a.Id))
                .ToDictionaryAsync(a => a.Id, a => a.Name, ct);
            IReadOnlyList<string>? unassignedRecipients = null;

            var notifications = new List<CRM.Models.Notification>();
            foreach (var conversation in breached)
            {
                conversation.IsSlaBreached = true;
                if (announced.Contains(conversation.Id)) continue;

                var recipients = VisibleOwners.IsRealUserId(conversation.OwnerId)
                    ? new[] { conversation.OwnerId!.Trim() }
                    : unassignedRecipients ??= await UnassignedRecipientsAsync(tenantId, ct);
                var customer = string.IsNullOrWhiteSpace(conversation.CustomerDisplayName) ? conversation.CustomerHandle : conversation.CustomerDisplayName;
                var channel = channels.GetValueOrDefault(conversation.ChannelAccountId, "a channel");
                var body = $"{customer} on {channel} has waited past the first-response target "
                           + $"({conversation.FirstResponseDueAt:yyyy-MM-dd HH:mm} UTC)"
                           + (VisibleOwners.IsRealUserId(conversation.OwnerId) ? "." : ", and nobody is assigned.");
                foreach (var recipient in recipients)
                {
                    var notification = new CRM.Models.Notification(recipient, NotificationTitle, body, TargetEntityName, conversation.Id) { Id = Guid.NewGuid(), CreatedBy = "0" };
                    _db.Add(notification);
                    notifications.Add(notification);
                }
            }
            await _db.SaveChangesAsync(ct);
            _logger.LogInformation("Conversation SLA: {Count} breached in tenant {TenantId}, {Notifications} notifications",
                breached.Count, tenantId, notifications.Count);

            foreach (var conversation in breached)
            {
                await _realtime.ConversationUpdatedAsync(tenantId, conversation.Id, CRM.Realtime.ConversationReasons.SlaBreached);
            }
            foreach (var notification in notifications)
            {
                await _realtime.NotificationCreatedAsync(notification.UserId, notification.Id, notification.TargetEntityName, notification.TargetEntityId);
            }
            return breached.Count;
        }

        /// <summary>The workspace's admins (CRM.Admin staff users) and managers (users someone reports to).</summary>
        private async System.Threading.Tasks.Task<IReadOnlyList<string>> UnassignedRecipientsAsync(string tenantId, CancellationToken ct)
        {
            var adminRole = RecordVisibility.AdminRole.ToUpperInvariant();
            var admins = await (from user in _authDb.Users
                                join userRole in _authDb.UserRoles on user.Id equals userRole.UserId
                                join role in _authDb.Roles on userRole.RoleId equals role.Id
                                where user.TenantId == tenantId && user.UserType == UserType.InternalStaff && role.NormalizedName == adminRole
                                select user.Id).ToListAsync(ct);
            var managers = await _db.Set<CRM.UserManagement.Models.UserManagement>().AsNoTracking()
                .Where(u => u.ManagerUserId != null).Select(u => u.ManagerUserId!).Distinct().ToListAsync(ct);
            var recipients = admins.Concat(managers).Where(VisibleOwners.IsRealUserId).Select(id => id.Trim())
                .Distinct(StringComparer.OrdinalIgnoreCase).ToList();
            if (recipients.Count == 0)
            {
                _logger.LogWarning("Conversation SLA: tenant {TenantId} has no admin or manager to notify of unassigned breaches", tenantId);
            }
            return recipients;
        }
    }
}
