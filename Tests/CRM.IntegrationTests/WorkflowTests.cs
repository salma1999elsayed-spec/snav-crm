using System.Net;
using System.Net.Http.Headers;
using System.Net.Http.Json;
using System.Text.Json;
using BuildingBlocks.Tenancy;
using CRM.Audit;
using CRM.Auth;
using CRM.Conversations;
using CRM.Tenants;
using CRM.Workflows;
using Microsoft.AspNetCore.Identity;
using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.DependencyInjection;
using Lead = CRM.Models.Lead;
using CrmTask = CRM.Models.Task;

namespace MyCrm.IntegrationTests;

/// <summary>
/// Step WF1: workflow rules (CRUD, validation, access, tenant isolation) and their execution on LeadCreated and
/// InboundMessageReceived: round-robin and specific assignment, follow-up tasks, automated replies with their loop
/// guards, failures that stay inside their rule, and the execution log. A workspace of its own: admin A, manager M
/// with reps R1 and R2, L (no team), a locked-out user X and an unconfirmed user U; a sandbox channel (the scripted
/// sandbox: sends succeed and are counted).
/// </summary>
public sealed class WorkflowTests : IClassFixture<ConversationJobsFactory>, IAsyncLifetime
{
    private const string AdminRole = "CRM.Admin";
    private readonly ConversationJobsFactory _api;
    private readonly HttpClient _client;
    private readonly string _tenant = Guid.NewGuid().ToString();
    private readonly string _a, _m, _r1, _r2, _l, _x, _u;
    private Guid _channel;
    private readonly string _run = $"wf{Guid.NewGuid():N}"[..10];

    public WorkflowTests(ConversationJobsFactory api)
    {
        _api = api;
        _client = api.CreateClient();
        // Ordered ids, so round robin's order (by id) is known: R1 before R2.
        var prefix = Guid.NewGuid().ToString("N")[..8];
        string Id(int n) => $"{prefix}-0000-4000-8000-{n:D12}";
        (_a, _m, _r1, _r2, _l, _x, _u) = (Id(1), Id(2), Id(3), Id(4), Id(5), Id(6), Id(7));
    }

    public async System.Threading.Tasks.Task InitializeAsync()
    {
        await _api.WithServices(async sp =>
        {
            var db = sp.GetRequiredService<CRM.Data.ApplicationDbContext>();
            db.Set<TenantRecord>().Add(new TenantRecord
            {
                Id = Guid.Parse(_tenant), Name = "WF1 automation", Slug = $"wf1-{_tenant[..8]}", Status = TenantStatus.Active, CreatedAt = DateTime.UtcNow,
            });
            await db.SaveChangesAsync();
            var users = sp.GetRequiredService<UserManager<AppUser>>();
            foreach (var (id, name, confirmed) in new[]
                     {
                         (_a, "Ada Admin", true), (_m, "Max Manager", true), (_r1, "Rae One", true), (_r2, "Rob Two", true), (_l, "Lou Lone", true),
                         (_x, "Xia Locked", true), (_u, "Uma Unconfirmed", false),
                     })
            {
                var email = $"{id}@wf1.example.com";
                var created = await users.CreateAsync(new AppUser
                {
                    Id = id, UserName = email, Email = email, EmailConfirmed = confirmed, TenantId = _tenant, UserType = UserType.InternalStaff, DisplayName = name,
                });
                Assert.True(created.Succeeded, string.Join(", ", created.Errors.Select(e => e.Description)));
            }
            var auth = sp.GetRequiredService<AuthDbContext>();
            var locked = await auth.Users.SingleAsync(u => u.Id == _x);
            locked.LockoutEnd = DateTimeOffset.UtcNow.AddDays(1);
            await auth.SaveChangesAsync();
            return 0;
        });
        await _api.WithDb(_tenant, async db =>
        {
            foreach (var (user, manager) in new (string, string?)[] { (_a, null), (_m, null), (_r1, _m), (_r2, _m), (_l, null) })
            {
                db.Add(new CRM.UserManagement.Models.UserManagement { Id = Guid.NewGuid(), UserId = user, ManagerUserId = manager, CreatedBy = "0" });
            }
            var channel = new ChannelAccount
            {
                Id = Guid.NewGuid(), ChannelType = ChannelType.Sandbox, Name = "WF1 sandbox", ExternalAccountId = "wf1-sandbox",
                Status = ChannelAccountStatus.Connected, CreatedBy = "0",
            };
            db.Add(channel);
            _channel = channel.Id;
            return await db.SaveChangesAsync();
        });
    }

    public async System.Threading.Tasks.Task DisposeAsync()
    {
        await _api.WithServices(async sp =>
        {
            var db = sp.GetRequiredService<CRM.Data.ApplicationDbContext>();
            var tables = await db.Database.SqlQueryRaw<string>(
                "SELECT QUOTENAME(SCHEMA_NAME(t.schema_id)) + '.' + QUOTENAME(t.name) AS Value FROM sys.tables t JOIN sys.columns c ON c.object_id = t.object_id " +
                "WHERE c.name = 'TenantId' AND SCHEMA_NAME(t.schema_id) IN ('CRM', 'auth') AND t.name <> 'AuditLog'").ToListAsync();
            for (var pass = 0; pass < 6 && tables.Count > 0; pass++)
            {
                foreach (var table in tables.ToList())
                {
                    try
                    {
                        await db.Database.ExecuteSqlRawAsync($"DELETE FROM {table} WHERE TenantId = {{0}}", _tenant);
                        tables.Remove(table);
                    }
                    catch (Microsoft.Data.SqlClient.SqlException) { }
                }
            }
            await db.Database.ExecuteSqlRawAsync("DELETE FROM [platform].[Tenant] WHERE Id = {0}", Guid.Parse(_tenant));
            return 0;
        });
    }

    // ---- rules API ----

    [Fact]
    public async System.Threading.Tasks.Task Admins_manage_rules_managers_read_them_and_others_are_refused()
    {
        var body = new
        {
            name = "Route web leads", trigger = "leadcreated", action = "AssignOwner",
            conditions = new[] { new { field = "SOURCECHANNEL", @operator = "Equals", value = "website" } },
            actionConfig = new { mode = "roundrobin", userIds = new[] { _r2, _r1 } },
        };
        using var created = await Send(HttpMethod.Post, "", Admin(), body);
        Assert.Equal(HttpStatusCode.Created, created.StatusCode);
        var rule = (await Json(created)).RootElement;
        var id = rule.GetProperty("id").GetGuid();
        Assert.Equal("LeadCreated", rule.GetProperty("trigger").GetString());
        Assert.True(rule.GetProperty("isEnabled").GetBoolean());
        Assert.Equal(10, rule.GetProperty("executionOrder").GetInt32());
        var condition = rule.GetProperty("conditions")[0];
        Assert.Equal(("sourceChannel", "equals", "Web"),
            (condition.GetProperty("field").GetString(), condition.GetProperty("operator").GetString(), condition.GetProperty("value").GetString()));
        Assert.Equal("RoundRobin", rule.GetProperty("actionConfig").GetProperty("mode").GetString());

        // Admin list: can edit. Manager: reads, cannot edit or write. A user with no team, portal, anonymous: refused.
        using (var list = await Send(HttpMethod.Get, "", Admin()))
        {
            var root = (await Json(list)).RootElement;
            Assert.True(root.GetProperty("canEdit").GetBoolean());
            Assert.Single(root.GetProperty("items").EnumerateArray());
        }
        using (var list = await Send(HttpMethod.Get, "", Token(_m)))
        {
            Assert.Equal(HttpStatusCode.OK, list.StatusCode);
            Assert.False((await Json(list)).RootElement.GetProperty("canEdit").GetBoolean());
        }
        using (var assignees = await Send(HttpMethod.Get, "assignees", Token(_m)))
        {
            var ids = (await Json(assignees)).RootElement.EnumerateArray().Select(u => u.GetProperty("id").GetString()).ToList();
            Assert.Equal(new[] { _a, _m, _r1, _r2, _l }.OrderBy(i => i), ids.OrderBy(i => i)); // not the locked or unconfirmed user
        }
        foreach (var (method, path) in new[] { (HttpMethod.Post, ""), (HttpMethod.Put, id.ToString()), (HttpMethod.Delete, id.ToString()) })
        {
            using var refused = await Send(method, path, Token(_m), body);
            Assert.Equal(HttpStatusCode.Forbidden, refused.StatusCode);
        }
        using (var notManager = await Send(HttpMethod.Get, "", Token(_l)))
        {
            Assert.Equal(HttpStatusCode.Forbidden, notManager.StatusCode);
            Assert.Equal("NotAManager", (await Json(notManager)).RootElement.GetProperty("title").GetString());
        }
        using (var logs = await Send(HttpMethod.Get, "logs", Token(_l))) Assert.Equal(HttpStatusCode.Forbidden, logs.StatusCode);
        using (var portal = await Send(HttpMethod.Get, "", _api.Token(_tenant, "PortalCustomer", _l))) Assert.Equal(HttpStatusCode.Forbidden, portal.StatusCode);
        using (var anonymous = await Send(HttpMethod.Get, "", null)) Assert.Equal(HttpStatusCode.Unauthorized, anonymous.StatusCode);

        // Toggle, then change the action's configuration; the round-robin cursor starts again.
        using (var off = await Send(HttpMethod.Put, id.ToString(), Admin(), new { isEnabled = false }))
        {
            Assert.Equal(HttpStatusCode.OK, off.StatusCode);
            var view = (await Json(off)).RootElement;
            Assert.False(view.GetProperty("isEnabled").GetBoolean());
            Assert.Equal("Route web leads", view.GetProperty("name").GetString());
            Assert.Equal("Web", view.GetProperty("conditions")[0].GetProperty("value").GetString());
        }
        using (var changed = await Send(HttpMethod.Put, id.ToString(), Admin(), new { actionConfig = new { mode = "Specific", userId = _r1 }, executionOrder = 5 }))
        {
            var view = (await Json(changed)).RootElement;
            Assert.Equal(_r1, view.GetProperty("actionConfig").GetProperty("userId").GetString());
            Assert.Equal(5, view.GetProperty("executionOrder").GetInt32());
        }

        // Audited as the admin's changes.
        var audit = await _api.WithDb(_tenant, db => db.Set<AuditLog>().AsNoTracking()
            .Where(a => a.EntityName == nameof(WorkflowRule) && a.EntityId == id.ToString()).Select(a => new { a.Action, a.ActorId }).ToListAsync());
        Assert.Contains(audit, a => a.Action == AuditActions.Create && a.ActorId == _a);
        Assert.Equal(2, audit.Count(a => a.Action == AuditActions.Update));

        using (var deleted = await Send(HttpMethod.Delete, id.ToString(), Admin())) Assert.Equal(HttpStatusCode.NoContent, deleted.StatusCode);
        using (var gone = await Send(HttpMethod.Get, id.ToString(), Admin())) Assert.Equal(HttpStatusCode.NotFound, gone.StatusCode);
    }

    [Fact]
    public async System.Threading.Tasks.Task Rules_are_validated_before_they_are_saved()
    {
        async System.Threading.Tasks.Task<string> Refused(object body, string key)
        {
            using var response = await Send(HttpMethod.Post, "", Admin(), body);
            Assert.Equal(HttpStatusCode.BadRequest, response.StatusCode);
            var errors = (await Json(response)).RootElement.GetProperty("errors");
            Assert.True(errors.TryGetProperty(key, out var reasons), $"{key} missing in {errors}");
            return reasons[0].GetString()!;
        }

        Assert.Contains("Name", await Refused(new { trigger = "LeadCreated", action = "AssignOwner", actionConfig = new { mode = "RoundRobin" } }, "name"), StringComparison.OrdinalIgnoreCase);
        Assert.Contains("Trigger must be one of", await Refused(new { name = "x", trigger = "LeadDeleted", action = "AssignOwner", actionConfig = new { mode = "RoundRobin" } }, "trigger"));
        Assert.Contains("needs a conversation", await Refused(new { name = "x", trigger = "LeadCreated", action = "SendAutoReply", actionConfig = new { text = "hi" } }, "action"));
        Assert.Contains("Field must be one of", await Refused(new
        {
            name = "x", trigger = "LeadCreated", action = "AssignOwner", actionConfig = new { mode = "RoundRobin" },
            conditions = new[] { new { field = "messageText", @operator = "contains", value = "x" } },
        }, "conditions[0].field"));
        Assert.Contains("Operator", await Refused(new
        {
            name = "x", trigger = "InboundMessageReceived", action = "AssignOwner", actionConfig = new { mode = "RoundRobin" },
            conditions = new[] { new { field = "isNewConversation", @operator = "equals", value = "true" } },
        }, "conditions[0].operator"));
        Assert.Contains("number", await Refused(new
        {
            name = "x", trigger = "LeadCreated", action = "AssignOwner", actionConfig = new { mode = "RoundRobin" },
            conditions = new[] { new { field = "amount", @operator = "greaterThan", value = "lots" } },
        }, "conditions[0].value"));
        Assert.Contains(_x, await Refused(new { name = "x", trigger = "LeadCreated", action = "AssignOwner", actionConfig = new { mode = "Specific", userId = _x } }, "actionConfig.userId"));
        Assert.Contains(_u, await Refused(new { name = "x", trigger = "LeadCreated", action = "AssignOwner", actionConfig = new { mode = "RoundRobin", userIds = new[] { _r1, _u } } }, "actionConfig.userIds"));
        Assert.Contains("0 to 365", await Refused(new { name = "x", trigger = "LeadCreated", action = "CreateFollowUpTask", actionConfig = new { subject = "Call", dueIn = 400, dueUnit = "Days" } }, "actionConfig.dueIn"));
        Assert.Contains("1000", await Refused(new { name = "x", trigger = "InboundMessageReceived", action = "SendAutoReply", actionConfig = new { text = new string('a', 1001) } }, "actionConfig.text"));
        Assert.Contains("CooldownMinutes", await Refused(new { name = "x", trigger = "InboundMessageReceived", action = "SendAutoReply", actionConfig = new { text = "hi", cooldownMinutes = 0 } }, "actionConfig.cooldownMinutes"));
        Assert.Equal(0, await _api.WithDb(_tenant, db => db.Set<WorkflowRule>().CountAsync()));
    }

    [Fact]
    public async System.Threading.Tasks.Task Rules_belong_to_their_workspace()
    {
        var id = await CreateRule(new { name = "Mine", trigger = "LeadCreated", action = "AssignOwner", actionConfig = new { mode = "Specific", userId = _r1 } });
        var devAdmin = _api.Token(CrmApiFactory.DevTenant, roles: new[] { AdminRole });

        // Another workspace's admin: not in their list, 404 on the rule, and their URL cannot reach this workspace.
        using (var list = await SendTo(CrmApiFactory.DevTenant, HttpMethod.Get, "", devAdmin))
        {
            Assert.DoesNotContain((await Json(list)).RootElement.GetProperty("items").EnumerateArray(), r => r.GetProperty("id").GetGuid() == id);
        }
        foreach (var method in new[] { HttpMethod.Get, HttpMethod.Put, HttpMethod.Delete })
        {
            using var other = await SendTo(CrmApiFactory.DevTenant, method, id.ToString(), devAdmin, new { isEnabled = false });
            Assert.Equal(HttpStatusCode.NotFound, other.StatusCode);
        }
        using (var mismatch = await SendTo(_tenant, HttpMethod.Get, "", devAdmin)) Assert.Equal(HttpStatusCode.Forbidden, mismatch.StatusCode);

        // A lead created in the dev workspace runs none of this workspace's rules.
        var devLead = await CreateLead(CrmApiFactory.DevTenant, devAdmin, "WF1 isolation");
        Assert.Equal(0, await _api.WithDb(_tenant, db => db.Set<WorkflowExecutionLog>().CountAsync()));
        Assert.Equal(0, await _api.WithDb(CrmApiFactory.DevTenant, db => db.Set<WorkflowExecutionLog>().CountAsync(l => l.EntityId == devLead)));
        await _api.WithDb(CrmApiFactory.DevTenant, async db =>
        {
            db.Remove(await db.Set<Lead>().SingleAsync(l => l.Id == devLead));
            return await db.SaveChangesAsync();
        });
        Assert.True(await _api.WithDb(_tenant, db => db.Set<WorkflowRule>().AnyAsync(r => r.Id == id && r.IsEnabled)));
    }

    // ---- LeadCreated ----

    [Fact]
    public async System.Threading.Tasks.Task New_leads_are_assigned_round_robin_and_get_a_follow_up_task()
    {
        var roundRobin = await CreateRule(new
        {
            name = "Round robin WF1 leads", trigger = "LeadCreated", action = "AssignOwner", executionOrder = 10,
            conditions = new[] { new { field = "company", @operator = "contains", value = "wf1" } },
            actionConfig = new { mode = "RoundRobin", userIds = new[] { _r2, _r1 } },
        });
        var later = await CreateRule(new
        {
            name = "Too late to assign", trigger = "LeadCreated", action = "AssignOwner", executionOrder = 20,
            actionConfig = new { mode = "Specific", userId = _m },
        });
        var task = await CreateRule(new
        {
            name = "Call new leads", trigger = "LeadCreated", action = "CreateFollowUpTask", executionOrder = 30,
            conditions = new[] { new { field = "company", @operator = "contains", value = "wf1" } },
            actionConfig = new { subject = "Call the new lead", dueIn = 2, dueUnit = "Days" },
        });
        await CreateRule(new { name = "Disabled", trigger = "LeadCreated", action = "AssignOwner", isEnabled = false, actionConfig = new { mode = "Specific", userId = _l } });

        var before = DateTime.UtcNow;
        var leads = new List<Guid>();
        for (var i = 0; i < 3; i++) leads.Add(await CreateLead(_tenant, Admin(), $"WF1 Co {i}"));
        var owners = await _api.WithDb(_tenant, db => db.Set<Lead>().AsNoTracking().Where(l => leads.Contains(l.Id)).ToDictionaryAsync(l => l.Id, l => l.OwnerId));
        Assert.Equal(new[] { _r1, _r2, _r1 }, leads.Select(l => owners[l]));

        var tasks = await _api.WithDb(_tenant, db => db.Set<CrmTask>().AsNoTracking().Where(t => t.LeadId != null && leads.Contains(t.LeadId.Value)).ToListAsync());
        Assert.Equal(3, tasks.Count);
        foreach (var t in tasks)
        {
            Assert.Equal("Call the new lead", t.Description);
            Assert.Equal(owners[t.LeadId!.Value], t.AssignedTo); // the owner the earlier rule assigned
            Assert.InRange(t.DeliveryDate!.Value, before.AddDays(2).AddMinutes(-1), DateTime.UtcNow.AddDays(2).AddMinutes(1));
        }

        // A lead the conditions do not match: only the unconditional rule runs (and is the first to assign it).
        var other = await CreateLead(_tenant, Admin(), "Other company");
        Assert.Equal(_m, await _api.WithDb(_tenant, db => db.Set<Lead>().Where(l => l.Id == other).Select(l => l.OwnerId).SingleAsync()));

        var logs = await _api.WithDb(_tenant, db => db.Set<WorkflowExecutionLog>().AsNoTracking().ToListAsync());
        Assert.Equal(3, logs.Count(l => l.RuleId == roundRobin && l.Status == WorkflowRunStatus.Succeeded));
        Assert.All(logs.Where(l => l.RuleId == later && leads.Contains(l.EntityId)), l =>
        {
            Assert.Equal(WorkflowRunStatus.Skipped, l.Status);
            Assert.Contains("Already assigned by an earlier rule", l.Summary);
        });
        Assert.Contains(logs, l => l.RuleId == later && l.EntityId == other && l.Status == WorkflowRunStatus.Succeeded);
        Assert.Equal(3, logs.Count(l => l.RuleId == task && l.Status == WorkflowRunStatus.Succeeded && l.Summary.StartsWith("Follow-up task")));
        Assert.DoesNotContain(logs, l => l.RuleName == "Disabled");
        Assert.DoesNotContain(logs, l => l.RuleId == roundRobin && l.EntityId == other); // not matched: not recorded

        // The change is audited as the rule, not as the admin who created the lead.
        var actors = await _api.WithDb(_tenant, db => db.Set<AuditLog>().AsNoTracking()
            .Where(a => a.EntityName == "Lead" && a.EntityId == leads[0].ToString() && a.Action == AuditActions.Update)
            .Select(a => new { a.ActorType, a.ActorId, a.ActorName }).ToListAsync());
        var actor = Assert.Single(actors);
        Assert.Equal((AuditActorTypes.System, $"workflow:{roundRobin}", "Workflow: Round robin WF1 leads"), (actor.ActorType, actor.ActorId, actor.ActorName));

        // The logs endpoint: newest first, filtered by rule and status.
        using var response = await Send(HttpMethod.Get, $"logs?ruleId={later}&status=skipped", Token(_m));
        var items = (await Json(response)).RootElement.EnumerateArray().ToList();
        Assert.Equal(3, items.Count);
        Assert.All(items, i => Assert.Equal("Skipped", i.GetProperty("status").GetString()));
        Assert.True(items[0].GetProperty("createdAt").GetDateTime() >= items[2].GetProperty("createdAt").GetDateTime());
        using (var listed = await Send(HttpMethod.Get, "", Admin()))
        {
            var view = (await Json(listed)).RootElement.GetProperty("items").EnumerateArray().Single(r => r.GetProperty("id").GetGuid() == task);
            Assert.Equal("Succeeded", view.GetProperty("lastRunStatus").GetString());
        }
    }

    [Fact]
    public async System.Threading.Tasks.Task A_failing_rule_records_a_safe_reason_and_the_next_rule_still_runs()
    {
        var specific = await CreateRule(new
        {
            name = "Big deals to Rob", trigger = "LeadCreated", action = "AssignOwner", executionOrder = 1,
            conditions = new[] { new { field = "amount", @operator = "greaterThan", value = "1000" } },
            actionConfig = new { mode = "Specific", userId = _r2 },
        });
        var task = await CreateRule(new
        {
            name = "Task for Rae", trigger = "LeadCreated", action = "CreateFollowUpTask", executionOrder = 2,
            actionConfig = new { subject = "Qualify", dueIn = 4, dueUnit = "Hours", assignTo = "Specific", userId = _r1 },
        });

        var big = await CreateLead(_tenant, Admin(), "Big Co", amount: 5000m);
        Assert.Equal(_r2, await _api.WithDb(_tenant, db => db.Set<Lead>().Where(l => l.Id == big).Select(l => l.OwnerId).SingleAsync()));

        // Rob leaves (locked out): the assignment fails with a reason that names no customer data; the task still comes.
        await LockAsync(_r2);
        var bigger = await CreateLead(_tenant, Admin(), "Bigger Co", amount: 9000m);
        var logs = await _api.WithDb(_tenant, db => db.Set<WorkflowExecutionLog>().AsNoTracking().Where(l => l.EntityId == bigger).ToListAsync());
        var failed = Assert.Single(logs, l => l.RuleId == specific);
        Assert.Equal(WorkflowRunStatus.Failed, failed.Status);
        Assert.Equal($"User {_r2} is not an active staff user of this workspace. Choose another user.", failed.Summary);
        Assert.DoesNotContain("Bigger", failed.Summary);
        Assert.Equal(WorkflowRunStatus.Succeeded, Assert.Single(logs, l => l.RuleId == task).Status);
        Assert.Equal(_a, await _api.WithDb(_tenant, db => db.Set<Lead>().Where(l => l.Id == bigger).Select(l => l.OwnerId).SingleAsync()));
        var t = await _api.WithDb(_tenant, db => db.Set<CrmTask>().AsNoTracking().SingleAsync(x => x.LeadId == bigger));
        Assert.Equal(_r1, t.AssignedTo);

        // A small lead does not match the first rule.
        var small = await CreateLead(_tenant, Admin(), "Small Co", amount: 10m);
        Assert.DoesNotContain(await _api.WithDb(_tenant, db => db.Set<WorkflowExecutionLog>().Where(l => l.EntityId == small).Select(l => l.RuleId).ToListAsync()), r => r == specific);
    }

    // ---- InboundMessageReceived ----

    [Fact]
    public async System.Threading.Tasks.Task Inbound_messages_assign_create_a_task_and_auto_reply_once_without_looping()
    {
        var assign = await CreateRule(new
        {
            name = "Unassigned to the team", trigger = "InboundMessageReceived", action = "AssignOwner", executionOrder = 1,
            conditions = new[] { new { field = "isAssigned", @operator = "isFalse", value = (string?)null } },
            actionConfig = new { mode = "RoundRobin", userIds = new[] { _r1, _r2 } },
        });
        var task = await CreateRule(new
        {
            name = "Follow up new chats", trigger = "InboundMessageReceived", action = "CreateFollowUpTask", executionOrder = 2,
            conditions = new[] { new { field = "isNewConversation", @operator = "isTrue", value = (string?)null }, new { field = "channelType", @operator = "equals", value = "sandbox" } },
            actionConfig = new { subject = "Reply to the new conversation", dueIn = 4, dueUnit = "Hours" },
        });
        var replyText = $"{_run} Thanks! We got your message and will answer soon.";
        var reply = await CreateRule(new
        {
            name = "Acknowledge", trigger = "InboundMessageReceived", action = "SendAutoReply", executionOrder = 3,
            actionConfig = new { text = replyText, cooldownMinutes = 60 },
        });

        var (conversationId, firstMessage) = await Inbound("customer-1", "Hello, is anyone there?");
        var conversation = await _api.WithDb(_tenant, db => db.Set<Conversation>().AsNoTracking().SingleAsync(c => c.Id == conversationId));
        Assert.Equal(_r1, conversation.OwnerId);
        Assert.Null(conversation.FirstResponseAt); // an automated reply is not a first response
        var followUp = await _api.WithDb(_tenant, db => db.Set<CrmTask>().AsNoTracking().SingleAsync(t => t.ConversationId == conversationId));
        Assert.Equal(("Reply to the new conversation", _r1), (followUp.Description, followUp.AssignedTo));
        var automated = await Outbound(conversationId);
        var sent = Assert.Single(automated);
        Assert.Equal((replyText, reply, MessageDeliveryStatus.Sent, WorkflowEngine.AutoReplySenderName),
            (sent.Body, sent.WorkflowRuleId!.Value, sent.DeliveryStatus, sent.SenderName));
        Assert.Equal(1, _api.Sandbox.Calls[replyText]);

        // The customer writes again: assigned already (not matched), not new (no task), the reply waits its cooldown.
        await Inbound("customer-1", "Any news?");
        // The channel echoes our automated reply back as an inbound message: no rule acts on it.
        var (_, echo) = await Inbound("customer-1", replyText.ToUpperInvariant());
        Assert.Single(await Outbound(conversationId));
        Assert.Equal(1, _api.Sandbox.Calls[replyText]);
        Assert.Single(await _api.WithDb(_tenant, db => db.Set<CrmTask>().Where(t => t.ConversationId == conversationId).ToListAsync()));

        var logs = await _api.WithDb(_tenant, db => db.Set<WorkflowExecutionLog>().AsNoTracking().Where(l => l.EntityId == conversationId)
            .OrderBy(l => l.CreatedAt).ToListAsync());
        Assert.Equal(new[] { assign, task, reply, reply, reply }, logs.Select(l => l.RuleId));
        Assert.All(logs.Take(3), l => Assert.Equal(WorkflowRunStatus.Succeeded, l.Status));
        Assert.Equal(WorkflowRunStatus.Skipped, logs[3].Status);
        Assert.StartsWith("Cooldown:", logs[3].Summary);
        Assert.Equal(WorkflowRunStatus.Skipped, logs[4].Status);
        Assert.StartsWith("Loop guard: the message repeats an automated reply", logs[4].Summary);
        Assert.All(logs, l => Assert.DoesNotContain("Hello", l.Summary));
        Assert.All(logs, l => Assert.Equal("Conversation", l.EntityType));

        // Another customer: their own conversation, the next user in turn, and their own reply.
        var (second, _) = await Inbound("customer-2", "Hi there");
        Assert.Equal(_r2, await _api.WithDb(_tenant, db => db.Set<Conversation>().Where(c => c.Id == second).Select(c => c.OwnerId).SingleAsync()));
        Assert.Single(await Outbound(second));
        Assert.Equal(2, _api.Sandbox.Calls[replyText]);
        Assert.NotEqual(firstMessage, echo);
    }

    [Fact]
    public async System.Threading.Tasks.Task A_conversation_gets_at_most_three_automated_replies_an_hour()
    {
        var rules = new List<Guid>();
        for (var i = 1; i <= 4; i++)
        {
            rules.Add(await CreateRule(new
            {
                name = $"Reply {i}", trigger = "InboundMessageReceived", action = "SendAutoReply", executionOrder = i,
                actionConfig = new { text = $"{_run} automated answer {i}" },
            }));
        }
        var (conversationId, _) = await Inbound("customer-cap", "Hello");
        Assert.Equal(3, (await Outbound(conversationId)).Count);
        var last = await _api.WithDb(_tenant, db => db.Set<WorkflowExecutionLog>().AsNoTracking().SingleAsync(l => l.RuleId == rules[3]));
        Assert.Equal(WorkflowRunStatus.Skipped, last.Status);
        Assert.Equal($"Loop guard: the conversation already had {WorkflowEngine.MaxAutoRepliesPerHour} automated replies in the last hour.", last.Summary);
    }

    [Fact]
    public async System.Threading.Tasks.Task Events_raised_while_a_workflow_runs_are_ignored()
    {
        await CreateRule(new { name = "Any lead", trigger = "LeadCreated", action = "AssignOwner", actionConfig = new { mode = "Specific", userId = _r1 } });
        var leadId = await _api.WithDb(_tenant, async db =>
        {
            var lead = new Lead("Nested", "Event", "Nested Co", null, null, null, null, null, null, null, null, null, null, null,
                null, null, null, null, null, null, null, null, false, null, null, null, null, null, null) { Id = Guid.NewGuid(), CreatedBy = _a };
            db.Add(lead);
            await db.SaveChangesAsync();
            return lead.Id;
        });
        await _api.WithServices(async sp =>
        {
            using (WorkflowExecutionScope.Begin())
            {
                await sp.GetRequiredService<WorkflowRunner>().RunAsync(WorkflowEvent.LeadCreated(_tenant, leadId));
            }
            return 0;
        });
        Assert.Equal(0, await _api.WithDb(_tenant, db => db.Set<WorkflowExecutionLog>().CountAsync(l => l.EntityId == leadId)));

        // Outside a run the same event is handled.
        await _api.WithServices(async sp =>
        {
            await sp.GetRequiredService<WorkflowRunner>().RunAsync(WorkflowEvent.LeadCreated(_tenant, leadId));
            return 0;
        });
        Assert.Equal(_r1, await _api.WithDb(_tenant, db => db.Set<Lead>().Where(l => l.Id == leadId).Select(l => l.OwnerId).SingleAsync()));
    }

    // ---- helpers ----

    private string Token(string userId, params string[] roles) => _api.Token(_tenant, userId: userId, roles: roles);

    private string Admin() => Token(_a, AdminRole);

    private System.Threading.Tasks.Task<HttpResponseMessage> Send(HttpMethod method, string path, string? token, object? body = null) =>
        SendTo(_tenant, method, path, token, body);

    private async System.Threading.Tasks.Task<HttpResponseMessage> SendTo(string tenant, HttpMethod method, string path, string? token, object? body = null)
    {
        var request = new HttpRequestMessage(method, $"/api/{tenant}/CRM/Workflows/v1{(path.Length > 0 ? "/" + path : "")}");
        if (token is not null) request.Headers.Authorization = new AuthenticationHeaderValue("Bearer", token);
        if (body is not null && method != HttpMethod.Get && method != HttpMethod.Delete) request.Content = JsonContent.Create(body);
        return await _client.SendAsync(request);
    }

    private static async System.Threading.Tasks.Task<JsonDocument> Json(HttpResponseMessage response) =>
        JsonDocument.Parse(await response.Content.ReadAsStringAsync());

    private async System.Threading.Tasks.Task<Guid> CreateRule(object body)
    {
        using var response = await Send(HttpMethod.Post, "", Admin(), body);
        var text = await response.Content.ReadAsStringAsync();
        Assert.True(response.StatusCode == HttpStatusCode.Created, text);
        return JsonDocument.Parse(text).RootElement.GetProperty("id").GetGuid();
    }

    private async System.Threading.Tasks.Task<Guid> CreateLead(string tenant, string token, string company, decimal? amount = null)
    {
        var request = new HttpRequestMessage(HttpMethod.Post, $"/api/{tenant}/CRM/Leads/v1")
        {
            Content = JsonContent.Create(new { firstName = "Wf", lastName = _run, company, amount, emailOptOut = false }),
        };
        request.Headers.Authorization = new AuthenticationHeaderValue("Bearer", token);
        using var response = await _client.SendAsync(request);
        var text = await response.Content.ReadAsStringAsync();
        Assert.True(response.IsSuccessStatusCode, text);
        return JsonDocument.Parse(text).RootElement.GetProperty("id").GetGuid();
    }

    /// <summary>A customer's message, processed as a delivery is (no request: the conversation is unassigned).</summary>
    private async System.Threading.Tasks.Task<(Guid ConversationId, Guid MessageId)> Inbound(string handle, string text) =>
        await _api.WithServices(async sp =>
        {
            using (sp.GetRequiredService<ITenantScope>().Begin(_tenant))
            {
                var db = sp.GetRequiredService<CRM.Data.ApplicationDbContext>();
                var account = await db.Set<ChannelAccount>().AsNoTracking().SingleAsync(a => a.Id == _channel);
                return await sp.GetRequiredService<ChannelDeliveryProcessor>().AddTestMessageAsync(account,
                    new InboundMessage($"test:{handle}", Guid.NewGuid().ToString("N"), handle, null, text, DateTime.UtcNow), CancellationToken.None);
            }
        });

    private System.Threading.Tasks.Task<List<ConversationMessage>> Outbound(Guid conversationId) =>
        _api.WithDb(_tenant, db => db.Set<ConversationMessage>().AsNoTracking()
            .Where(m => m.ConversationId == conversationId && m.Direction == MessageDirection.Outbound).ToListAsync());

    private System.Threading.Tasks.Task LockAsync(string userId) => _api.WithServices(async sp =>
    {
        var auth = sp.GetRequiredService<AuthDbContext>();
        var user = await auth.Users.SingleAsync(u => u.Id == userId);
        user.LockoutEnd = DateTimeOffset.UtcNow.AddDays(1);
        return await auth.SaveChangesAsync();
    });
}
