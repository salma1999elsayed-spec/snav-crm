using BuildingBlocks.Tenancy;
using CRM.Data;
using CRM.Messaging;
using CRM.SendEmail;
using CRM.Shared;
using Microsoft.EntityFrameworkCore;
using GNavCompliance.Shared;
namespace CRM
{
    /// <summary>
    /// Hangfire jobs. Each runs once per configured tenant, in its own DI scope with that tenant set
    /// (<see cref="ITenantScope"/>), so the tenant query filter applies as it does in a request.
    /// </summary>
    public class BackgroundServices
    {
        private readonly ILogger<BackgroundServices> _logger;
        private readonly IServiceProvider _sp;
        private readonly ITenantRegistry _tenants;
        private readonly ITenantScope _tenantScope;

        public BackgroundServices(
            ILogger<BackgroundServices> logger,
            IServiceProvider sp,
            ITenantRegistry tenants,
            ITenantScope tenantScope)
        {
            _logger = logger;
            _sp = sp;
            _tenants = tenants;
            _tenantScope = tenantScope;
        }

        /// <summary>Runs <paramref name="work"/> for each tenant; a failing tenant is logged and the rest still run.</summary>
        private async System.Threading.Tasks.Task ForEachTenantAsync(string job, Func<IServiceProvider, string, System.Threading.Tasks.Task> work)
        {
            var tenants = await _tenants.GetActiveAsync();
            if (tenants.Count == 0)
            {
                _logger.LogWarning("{Job}: no active tenants", job);
                return;
            }

            foreach (var tenant in tenants)
            {
                try
                {
                    using (_tenantScope.Begin(tenant.Id))
                    await using (var scope = _sp.CreateAsyncScope())
                    {
                        _logger.LogInformation("{Job}: processing tenant {TenantId}", job, tenant.Id);
                        await work(scope.ServiceProvider, tenant.Id);
                    }
                }
                catch (Exception ex)
                {
                    _logger.LogError(ex, "{Job}: error processing tenant {TenantId}", job, tenant.Id);
                }
            }
        }

        // This checks meetings and sends emails as reminders
        public async System.Threading.Tasks.Task CheckMeetingsAndSendEmails()
        {
            _logger.LogInformation("CheckMeetingsAndSendEmails started at {Time}", DateTime.UtcNow);

            var meetings = new List<Meeting.Models.Meeting>();
            await ForEachTenantAsync(nameof(CheckMeetingsAndSendEmails), async (services, _) =>
            {
                var tenantContext = services.GetRequiredService<ApplicationDbContext>();
                var meets = await tenantContext.Set<Meeting.Models.Meeting>()
                                    .Include(x => x.Contact)
                                    .Where(x => x.From.Date == DateTime.UtcNow.Date)
                                    .ToListAsync();
                meetings.AddRange(meets);
            });

            foreach (var meeting in meetings)
            {
                // Send Email Event
                var sendEmailEvent = new RequestForSendMailCreatedDomainEvent()
                {
                    CcRecipients = null, // CC recipients (if any)
                    ToName = meeting.Contact.FullName, // Recipient's name
                    ToAddress = meeting.Contact.Email ?? "", // Recipient's email address
                    Attachments = null, // Attachments (if any)
                    BccRecipients = null, // BCC recipients (if any)
                    ConfigId = null, // Email configuration ID (optional)
                    Content = EmailTemplates.MeetingInvitation(
                        meeting.Contact.FullName ?? "------",
                        meeting.Title ?? "-----",
                        meeting.Description ?? "------",
                        meeting.From.ToShortTimeString(),
                        meeting.To.ToShortTimeString()), // Email body content
                    Subject = "Meeting Invitation", // Email subject line
                    TempletId = null, // Template ID (if any)
                    dynamicData = null, // dynamicData (if any)
                };

                meeting.AddDomainEvent(sendEmailEvent);
            }

            _logger.LogInformation("CheckMeetingsAndSendEmails completed at {Time}", DateTime.UtcNow);
        }

        // This checks activities and sends emails as reminders
        public async System.Threading.Tasks.Task CheckActivitiesAndSendEmails()
        {
            _logger.LogInformation("CheckActivitiesAndSendEmails started at {Time}", DateTime.UtcNow);

            var activities = new List<CRM.Models.Activity>();
            await ForEachTenantAsync(nameof(CheckActivitiesAndSendEmails), async (services, _) =>
            {
                var tenantContext = services.GetRequiredService<ApplicationDbContext>();
                var items = await tenantContext.Set<CRM.Models.Activity>()
                            .Include(x => x.Account)
                            .Where(x => x.StartDateTime.Value.Date == DateTime.UtcNow.Date)
                            .ToListAsync();
                activities.AddRange(items);
            });

            foreach (var activity in activities)
            {
                // Send Email Event
                var sendEmailEvent = new RequestForSendMailCreatedDomainEvent()
                {
                    CcRecipients = null, // CC recipients (if any)
                    ToName = activity.Account.OwnerName, // Recipient's name
                    ToAddress = activity.Account.Email ?? "", // Recipient's email address
                    Attachments = null, // Attachments (if any)
                    BccRecipients = null, // BCC recipients (if any)
                    ConfigId = null, // Email configuration ID (optional)
                    Content = EmailTemplates.ActivityReminder(
                        activity.Account.OwnerName ?? "------",
                        activity.Subject ?? "-----",
                        activity.Description ?? "------",
                        activity.StartDateTime.Value.ToShortTimeString(),
                        activity.EndDateTime.Value.ToShortTimeString()), // Email body content
                    Subject = "Activity Start Reminder", // Email subject line
                    TempletId = null, // Template ID (if any)
                    dynamicData = null, // dynamicData (if any)
                };

                activity.AddDomainEvent(sendEmailEvent);
            }

            _logger.LogInformation("CheckActivitiesAndSendEmails completed at {Time}", DateTime.UtcNow);
        }

        // This checks the ended activities and sends emails as reminders
        public async System.Threading.Tasks.Task CheckEndedActivitiesAndSendEmails()
        {
            _logger.LogInformation("CheckEndedActivitiesAndSendEmails started at {Time}", DateTime.UtcNow);

            var activities = new List<CRM.Models.Activity>();
            await ForEachTenantAsync(nameof(CheckEndedActivitiesAndSendEmails), async (services, _) =>
            {
                var tenantContext = services.GetRequiredService<ApplicationDbContext>();
                var items = await tenantContext.Set<CRM.Models.Activity>()
                            .Include(x => x.Account)
                            .Where(x => x.EndDateTime.Value.Date == DateTime.UtcNow.Date)
                            .ToListAsync();
                activities.AddRange(items);
            });

            foreach (var activity in activities)
            {
                // Send Email Event
                var sendEmailEvent = new RequestForSendMailCreatedDomainEvent()
                {
                    CcRecipients = null, // CC recipients (if any)
                    ToName = activity.Account.OwnerName, // Recipient's name
                    ToAddress = activity.Account.Email ?? "", // Recipient's email address
                    Attachments = null, // Attachments (if any)
                    BccRecipients = null, // BCC recipients (if any)
                    ConfigId = null, // Email configuration ID (optional)
                    Content = EmailTemplates.ActivityReminder(
                        activity.Account.OwnerName ?? "------",
                        activity.Subject ?? "-----",
                        activity.Description ?? "------",
                        activity.StartDateTime.Value.ToShortTimeString(),
                        activity.EndDateTime.Value.ToShortTimeString()), // Email body content
                    Subject = "Activity End Reminder", // Email subject line
                    TempletId = null, // Template ID (if any)
                    dynamicData = null, // dynamicData (if any)
                };

                activity.AddDomainEvent(sendEmailEvent);
            }

            _logger.LogInformation("CheckEndedActivitiesAndSendEmails completed at {Time}", DateTime.UtcNow);
        }

        // This checks the ended Today Opportunity
        public async System.Threading.Tasks.Task CheckEndedOpportunity()
        {
            _logger.LogInformation("CheckEndedOpportunity started at {Time}", DateTime.UtcNow);

            var opportunitys = new List<Models.Opportunity>();
            await ForEachTenantAsync(nameof(CheckEndedOpportunity), async (services, _) =>
            {
                var tenantContext = services.GetRequiredService<ApplicationDbContext>();
                var items = await tenantContext.Set<CRM.Models.Opportunity>()
                            .Include(x => x.Account)
                            .Where(x => x.ExpectedCloseDate.Value.Date == DateTime.UtcNow.Date)
                            .ToListAsync();
                opportunitys.AddRange(items);
            });

            foreach (var opportunity in opportunitys)
            {
                //ToDo: Send Notification To the Responsble of the opportunity
                var notificationEvent = new RequestForNotificationCreatedDomainEvent(
                    $"private:{opportunity.CreatedBy}", // Group ID
                    "Eneded opportunity", // Title of the notification
                    $"The opportunity ({opportunity.Description}) Will Ended Today", // Content of the notification
                    new Dictionary<string, string> { { "someKey", "someValue" } })
                {
                    NotificationArea = ModuleNames.CRM // Notification area (e.g., workflow, user tasks)
                };
            }

            _logger.LogInformation("CheckEndedOpportunity completed at {Time}", DateTime.UtcNow);
        }

        /// <summary>
        /// Sends the task and meeting reminders that are due, tenant by tenant. Each tenant's run is
        /// a command (SendDueReminders), so its notifications go out like any other saved change.
        /// </summary>
        public System.Threading.Tasks.Task SendActivityReminders() =>
            ForEachTenantAsync(nameof(SendActivityReminders), async (services, _) =>
            {
                var mediator = services.GetRequiredService<MediatR.IMediator>();
                await mediator.Send(new CRM.Task.Features.SendingReminders.V1.SendDueReminders());
            });

        /// <summary>
        /// Channel webhook deliveries left Received (not processed on receipt) or Failed with attempts left: processed
        /// again, per tenant. The delivery rows are the queue, so nothing is lost with Hangfire's in-memory storage.
        /// </summary>
        public System.Threading.Tasks.Task RetryChannelDeliveries() =>
            ForEachTenantAsync(nameof(RetryChannelDeliveries), async (services, tenantId) =>
            {
                var retried = await services.GetRequiredService<CRM.Conversations.ChannelDeliveryProcessor>().RetryPendingAsync(CancellationToken.None);
                if (retried > 0)
                {
                    _logger.LogInformation("RetryChannelDeliveries: {Count} deliveries processed for tenant {TenantId}", retried, tenantId);
                }
            });

        /// <summary>
        /// Outbound conversation messages (replies) still Queued, or Failed with attempts left, whose next attempt is
        /// due: sent again, per tenant. The message rows are the queue.
        /// </summary>
        [Hangfire.DisableConcurrentExecution(timeoutInSeconds: 60)]
        public System.Threading.Tasks.Task DispatchQueuedMessages() =>
            ForEachTenantAsync(nameof(DispatchQueuedMessages), async (services, tenantId) =>
            {
                var tried = await services.GetRequiredService<CRM.Conversations.OutboundMessageDispatcher>().RetryDueAsync(CancellationToken.None);
                if (tried > 0)
                {
                    _logger.LogInformation("DispatchQueuedMessages: {Count} messages tried for tenant {TenantId}", tried, tenantId);
                }
            });

        /// <summary>New e-mail in the mailboxes of Email channels with IMAP settings, per tenant (EmailInboxPoller).</summary>
        [Hangfire.DisableConcurrentExecution(timeoutInSeconds: 120)]
        public System.Threading.Tasks.Task PollEmailInboxes() =>
            ForEachTenantAsync(nameof(PollEmailInboxes), async (services, tenantId) =>
            {
                await services.GetRequiredService<CRM.Conversations.Email.EmailInboxPoller>().PollAllAsync(CancellationToken.None);
            });

        /// <summary>Conversations past their first-response target with no reply: marked breached and announced, per tenant.</summary>
        [Hangfire.DisableConcurrentExecution(timeoutInSeconds: 60)]
        public System.Threading.Tasks.Task CheckConversationSla() =>
            ForEachTenantAsync(nameof(CheckConversationSla), (services, tenantId) =>
                services.GetRequiredService<CRM.Conversations.ConversationSlaSweep>().RunAsync(tenantId, CancellationToken.None));

        // This checks Cases past their SLA deadline and auto-escalates them
        public async System.Threading.Tasks.Task CheckOverdueCasesAndEscalate()
        {
            _logger.LogInformation("CheckOverdueCasesAndEscalate started at {Time}", DateTime.UtcNow);
            var now = DateTime.UtcNow;
            await ForEachTenantAsync(nameof(CheckOverdueCasesAndEscalate), async (services, tenantId) =>
            {
                var tenantContext = services.GetRequiredService<ApplicationDbContext>();
                var overdueCases = await tenantContext.Set<CRM.Models.Case>()
                    .Where(x => x.SlaDueDate != null && x.SlaDueDate < now && x.Status != "Closed" && !x.IsEscalated)
                    .ToListAsync();

                foreach (var c in overdueCases)
                {
                    c.IsEscalated = true;
                    var escalation = new CRM.Models.CaseEscalation(c.Id, c.OwnerId, "Manager", "SLA breach — auto-escalated", now);
                    await tenantContext.AddAsync(escalation);

                    var notification = new CRM.Models.Notification(
                        c.OwnerId ?? "0",
                        "Case SLA Breached",
                        $"Case '{c.Subject}' has breached its SLA and was auto-escalated.",
                        "Case",
                        c.Id
                    );
                    await tenantContext.AddAsync(notification);
                }

                if (overdueCases.Any())
                    await tenantContext.SaveChangesAsync();

                _logger.LogInformation("Escalated {Count} overdue Cases for tenant {TenantId}", overdueCases.Count, tenantId);
            });
            _logger.LogInformation("CheckOverdueCasesAndEscalate completed at {Time}", DateTime.UtcNow);
        }
    }
}
