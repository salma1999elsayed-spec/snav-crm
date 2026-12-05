using System.Net;
using System.Net.Http.Headers;
using System.Net.Http.Json;
using System.Text.Json;
using CRM.Audit;
using CRM.Conversations;
using Microsoft.AspNetCore.DataProtection;
using Microsoft.Data.SqlClient;
using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.DependencyInjection;

namespace MyCrm.IntegrationTests;

/// <summary>
/// Omnichannel step A1: CRM.ChannelAccount, CRM.Conversation and CRM.ConversationMessage (the data model only).
/// Test channel accounts are named "t-conv …"; they, their conversations and messages are removed before and after
/// every test, in both dev tenants.
/// </summary>
public sealed class ConversationModelTests : IClassFixture<CrmApiFactory>, IAsyncLifetime
{
    private const string Tenant = CrmApiFactory.DevTenant;
    private const string Second = CrmApiFactory.SecondDevTenant;
    private const string Manager = CrmApiFactory.ManagerId;
    private const string Prefix = "t-conv ";

    private readonly CrmApiFactory _api;

    public ConversationModelTests(CrmApiFactory api) => _api = api;

    public Task InitializeAsync() => RemoveTestRows();

    public Task DisposeAsync() => RemoveTestRows();

    private async Task RemoveTestRows()
    {
        foreach (var tenant in new[] { Tenant, Second })
        {
            await _api.WithDb(tenant, async db =>
            {
                var accounts = await db.Set<ChannelAccount>().Where(a => a.Name.StartsWith(Prefix)).Select(a => a.Id).ToListAsync();
                db.RemoveRange(await db.Set<ConversationMessage>().Where(m => accounts.Contains(m.ChannelAccountId)).ToListAsync());
                db.RemoveRange(await db.Set<Conversation>().Where(c => accounts.Contains(c.ChannelAccountId)).ToListAsync());
                await db.SaveChangesAsync();
                db.RemoveRange(await db.Set<ChannelAccount>().Where(a => accounts.Contains(a.Id)).ToListAsync());
                return await db.SaveChangesAsync();
            });
        }
    }

    // ---- persistence ----

    [Fact]
    public async Task Channel_accounts_conversations_and_messages_are_stored_with_their_defaults()
    {
        var account = await NewChannelAccount(Tenant, ChannelType.WhatsApp, external: "1555000111");
        var conversation = await NewConversation(Tenant, account, "thread-1");
        var due = new DateTime(2026, 11, 28, 10, 15, 0, DateTimeKind.Utc);
        await _api.WithDb(Tenant, async db =>
        {
            var c = await db.Set<Conversation>().SingleAsync(x => x.Id == conversation);
            c.FirstInboundAt = due.AddMinutes(-15);
            c.FirstResponseDueAt = due;
            c.LastMessageAt = due.AddMinutes(-15);
            c.LastMessagePreview = "Hello, is this in stock?";
            c.UnreadCount = 1;
            db.Add(Message(account, conversation, MessageDirection.Inbound, "wamid.1", "Hello, is this in stock?", MessageDeliveryStatus.Received));
            db.Add(Message(account, conversation, MessageDirection.Outbound, null, "Yes, it is.", MessageDeliveryStatus.Queued, author: Manager));
            return await db.SaveChangesAsync();
        });

        var stored = await _api.WithDb(Tenant, async db => (
            Account: await db.Set<ChannelAccount>().AsNoTracking().SingleAsync(x => x.Id == account),
            Conversation: await db.Set<Conversation>().AsNoTracking().SingleAsync(x => x.Id == conversation),
            Messages: await db.Set<ConversationMessage>().AsNoTracking().Where(m => m.ConversationId == conversation).OrderBy(m => m.Direction).ToListAsync()));

        Assert.Equal(Tenant, stored.Account.TenantId);
        Assert.Equal(ChannelType.WhatsApp, stored.Account.ChannelType);
        Assert.Equal(ChannelAccountStatus.Disconnected, stored.Account.Status);
        Assert.Equal(15, stored.Account.FirstResponseSlaMinutes);
        Assert.Equal(Tenant, stored.Conversation.TenantId);
        Assert.Equal(ConversationStatus.Open, stored.Conversation.Status);
        Assert.Null(stored.Conversation.OwnerId); // created without a user: unassigned
        Assert.Equal(due, DateTime.SpecifyKind(stored.Conversation.FirstResponseDueAt!.Value, DateTimeKind.Utc));
        Assert.False(stored.Conversation.IsSlaBreached);
        Assert.Equal(1, stored.Conversation.UnreadCount);
        Assert.Equal(new[] { MessageDirection.Inbound, MessageDirection.Outbound }, stored.Messages.Select(m => m.Direction));
        Assert.Equal(MessageDeliveryStatus.Received, stored.Messages[0].DeliveryStatus);
        Assert.Equal(MessageDeliveryStatus.Queued, stored.Messages[1].DeliveryStatus);
        Assert.Equal(Manager, stored.Messages[1].AuthorUserId);
        Assert.All(stored.Messages, m => Assert.Equal(Tenant, m.TenantId));

        // Enums are kept by name, as the other tables keep theirs.
        var raw = await _api.WithDb(Tenant, db => db.Database
            .SqlQuery<string>($"SELECT ChannelType + '/' + Status AS [Value] FROM CRM.ChannelAccount WHERE Id = {account}").SingleAsync());
        Assert.Equal("WhatsApp/Disconnected", raw);
    }

    [Fact]
    public async Task A_new_conversation_created_by_a_user_is_assigned_to_them()
    {
        var account = await NewChannelAccount(Tenant, ChannelType.Sandbox);
        var conversation = await NewConversation(Tenant, account, "thread-own", createdBy: Manager);
        Assert.Equal(Manager, await _api.WithDb(Tenant, db => db.Set<Conversation>().Where(c => c.Id == conversation).Select(c => c.OwnerId).SingleAsync()));
    }

    [Fact]
    public async Task Credentials_are_encrypted_with_data_protection()
    {
        var protection = _api.Services.GetRequiredService<IDataProtectionProvider>();
        var protectedValue = ChannelCredentials.Protect(protection, "EAAG-secret-token");
        Assert.NotNull(protectedValue);
        Assert.DoesNotContain("EAAG-secret-token", protectedValue);
        Assert.Equal("EAAG-secret-token", ChannelCredentials.Unprotect(protection, protectedValue));
        Assert.Null(ChannelCredentials.Protect(protection, ""));
        Assert.Null(ChannelCredentials.Unprotect(protection, null));
    }

    // ---- workspace isolation ----

    [Fact]
    public async Task Each_workspace_sees_only_its_own_channels_conversations_and_messages()
    {
        var mine = await NewChannelAccount(Tenant, ChannelType.Sandbox);
        var mineConversation = await NewConversation(Tenant, mine, "same-thread");
        await AddMessage(Tenant, mine, mineConversation, "same-message");
        var theirs = await NewChannelAccount(Second, ChannelType.Sandbox);
        var theirConversation = await NewConversation(Second, theirs, "same-thread"); // the same ids in another workspace are fine
        await AddMessage(Second, theirs, theirConversation, "same-message");

        var seenHere = await _api.WithDb(Tenant, async db => (
            await db.Set<ChannelAccount>().AnyAsync(a => a.Id == theirs),
            await db.Set<Conversation>().AnyAsync(c => c.Id == theirConversation),
            await db.Set<ConversationMessage>().AnyAsync(m => m.ConversationId == theirConversation),
            await db.Set<Conversation>().AnyAsync(c => c.Id == mineConversation)));
        Assert.Equal((false, false, false, true), seenHere);

        var seenThere = await _api.WithDb(Second, async db => (
            await db.Set<ChannelAccount>().AnyAsync(a => a.Id == mine),
            await db.Set<Conversation>().AnyAsync(c => c.Id == mineConversation),
            await db.Set<ConversationMessage>().AnyAsync(m => m.ConversationId == mineConversation)));
        Assert.Equal((false, false, false), seenThere);

        // A row stamped for another workspace is refused.
        var refused = await Assert.ThrowsAnyAsync<Exception>(() => _api.WithDb(Tenant, db =>
        {
            db.Add(new ChannelAccount { Id = Guid.NewGuid(), Name = Prefix + "intruder", TenantId = Second, CreatedBy = "0" });
            return db.SaveChangesAsync();
        }));
        Assert.Contains("tenant", refused.Message, StringComparison.OrdinalIgnoreCase);
    }

    // ---- unique keys ----

    [Fact]
    public async Task A_thread_is_stored_once_per_channel_account()
    {
        var account = await NewChannelAccount(Tenant, ChannelType.Sandbox);
        var other = await NewChannelAccount(Tenant, ChannelType.Sandbox);
        await NewConversation(Tenant, account, "thread-dup");

        var error = await Assert.ThrowsAsync<DbUpdateException>(() => NewConversation(Tenant, account, "thread-dup"));
        Assert.Equal(2601, Assert.IsType<SqlException>(error.InnerException).Number);
        Assert.Contains("UX_Conversation_TenantId_ChannelAccountId_ExternalThreadId", error.InnerException!.Message);

        await NewConversation(Tenant, other, "thread-dup"); // another account may have the same thread id
    }

    [Fact]
    public async Task A_provider_message_is_stored_once_per_channel_account()
    {
        var account = await NewChannelAccount(Tenant, ChannelType.Sandbox);
        var other = await NewChannelAccount(Tenant, ChannelType.Sandbox);
        var conversation = await NewConversation(Tenant, account, "thread-m");
        var otherConversation = await NewConversation(Tenant, other, "thread-m");
        await AddMessage(Tenant, account, conversation, "msg-1");

        var error = await Assert.ThrowsAsync<DbUpdateException>(() => AddMessage(Tenant, account, conversation, "msg-1"));
        Assert.Equal(2601, Assert.IsType<SqlException>(error.InnerException).Number);
        Assert.Contains("UX_ConversationMessage_TenantId_ChannelAccountId_ExternalMessageId", error.InnerException!.Message);

        await AddMessage(Tenant, other, otherConversation, "msg-1"); // another account may have the same message id
        await AddMessage(Tenant, account, conversation, null);       // outbound messages not sent yet have none:
        await AddMessage(Tenant, account, conversation, null);       // any number of them
        Assert.Equal(3, await _api.WithDb(Tenant, db => db.Set<ConversationMessage>().CountAsync(m => m.ConversationId == conversation)));
    }

    // ---- delete rules ----

    [Fact]
    public async Task Messages_go_with_their_conversation_and_a_channel_account_in_use_is_kept()
    {
        var account = await NewChannelAccount(Tenant, ChannelType.Sandbox);
        var conversation = await NewConversation(Tenant, account, "thread-del");
        await AddMessage(Tenant, account, conversation, "m-del");

        var refused = await Assert.ThrowsAsync<DbUpdateException>(() => _api.WithDb(Tenant, async db =>
        {
            db.Remove(await db.Set<ChannelAccount>().SingleAsync(a => a.Id == account));
            return await db.SaveChangesAsync();
        }));
        Assert.Equal(547, Assert.IsType<SqlException>(refused.InnerException).Number); // the foreign key

        await _api.WithDb(Tenant, async db =>
        {
            db.Remove(await db.Set<Conversation>().SingleAsync(c => c.Id == conversation));
            return await db.SaveChangesAsync();
        });
        Assert.Equal(0, await _api.WithDb(Tenant, db => db.Set<ConversationMessage>().CountAsync(m => m.ConversationId == conversation)));
    }

    [Fact]
    public async Task Deleting_a_linked_record_clears_only_that_link_and_keeps_the_conversation()
    {
        var account = await NewChannelAccount(Tenant, ChannelType.Sandbox);
        var conversation = await NewConversation(Tenant, account, "thread-links");
        var lead = await NewRecord<CRM.Models.Lead>();
        var contact = await NewRecord<CRM.Models.Contact>();
        var opportunity = await NewRecord<CRM.Models.Opportunity>();
        var crmAccount = await NewAccountThroughApi();
        await Link(conversation, lead, contact, crmAccount, opportunity);

        // Through the context: lead and opportunity together, then the contact.
        await _api.WithDb(Tenant, async db =>
        {
            db.Remove(await db.Set<CRM.Models.Lead>().SingleAsync(x => x.Id == lead));
            db.Remove(await db.Set<CRM.Models.Opportunity>().SingleAsync(x => x.Id == opportunity));
            return await db.SaveChangesAsync();
        });
        Assert.Equal((null, contact, crmAccount, null), await Links(conversation));

        await _api.WithDb(Tenant, async db =>
        {
            db.Remove(await db.Set<CRM.Models.Contact>().SingleAsync(x => x.Id == contact));
            return await db.SaveChangesAsync();
        });
        Assert.Equal((null, null, crmAccount, null), await Links(conversation));

        // Through the API, as a user deletes an account.
        using (var request = new HttpRequestMessage(HttpMethod.Delete, $"/api/{Tenant}/CRM/Accounts/v1/{crmAccount}"))
        {
            request.Headers.Authorization = new AuthenticationHeaderValue("Bearer", _api.Token(userId: Manager));
            using var response = await _api.CreateClient().SendAsync(request);
            Assert.Equal(HttpStatusCode.OK, response.StatusCode);
        }
        Assert.Equal((null, null, null, null), await Links(conversation));
        Assert.True(await _api.WithDb(Tenant, db => db.Set<Conversation>().AnyAsync(c => c.Id == conversation)));

        // Each unlink is audited as an update of the conversation.
        var unlinked = await _api.WithDb(Tenant, async db => (await db.Set<AuditLog>().AsNoTracking()
                .Where(a => a.EntityName == nameof(Conversation) && a.EntityId == conversation.ToString() && a.Action == "Update")
                .ToListAsync())
            .SelectMany(a => AuditCapture.ParseChanges(a.Changes)).Where(c => c.New == null).Select(c => c.Field).OrderBy(f => f).ToList());
        Assert.Equal(new[] { "AccountId", "ContactId", "LeadId", "OpportunityId" }, unlinked);
    }

    [Fact]
    public async Task The_database_refuses_a_link_to_a_record_that_does_not_exist()
    {
        var account = await NewChannelAccount(Tenant, ChannelType.Sandbox);
        var conversation = await NewConversation(Tenant, account, "thread-dangling");
        var error = await Assert.ThrowsAsync<DbUpdateException>(() => _api.WithDb(Tenant, async db =>
        {
            (await db.Set<Conversation>().SingleAsync(c => c.Id == conversation)).LeadId = Guid.NewGuid();
            return await db.SaveChangesAsync();
        }));
        Assert.Equal(547, Assert.IsType<SqlException>(error.InnerException).Number);
    }

    // ---- audit ----

    [Fact]
    public async Task Messages_are_never_audited_and_credential_values_never_reach_the_audit_log()
    {
        var protection = _api.Services.GetRequiredService<IDataProtectionProvider>();
        var account = await NewChannelAccount(Tenant, ChannelType.WhatsApp, credentials: ChannelCredentials.Protect(protection, "first-token"));
        var conversation = await NewConversation(Tenant, account, "thread-audit");
        await AddMessage(Tenant, account, conversation, "m-audit-1");
        await AddMessage(Tenant, account, conversation, "m-audit-2");
        string? firstProtected = null;
        await _api.WithDb(Tenant, async db =>
        {
            var a = await db.Set<ChannelAccount>().SingleAsync(x => x.Id == account);
            firstProtected = a.Credentials;
            a.Credentials = ChannelCredentials.Protect(protection, "second-token");
            return await db.SaveChangesAsync();
        });
        await _api.WithDb(Tenant, async db =>
        {
            (await db.Set<ChannelAccount>().SingleAsync(x => x.Id == account)).Credentials = null;
            return await db.SaveChangesAsync();
        });

        var rows = await _api.WithDb(Tenant, db => db.Set<AuditLog>().AsNoTracking().IgnoreQueryFilters()
            .Where(a => a.EntityName == nameof(ConversationMessage)
                        || (a.EntityName == nameof(ChannelAccount) && a.EntityId == account.ToString())
                        || (a.EntityName == nameof(Conversation) && a.EntityId == conversation.ToString()))
            .OrderBy(a => a.CreatedAt).ToListAsync());

        Assert.DoesNotContain(rows, r => r.EntityName == nameof(ConversationMessage));
        Assert.Contains(rows, r => r.EntityName == nameof(Conversation) && r.Action == "Create"); // conversations are audited

        var channel = rows.Where(r => r.EntityName == nameof(ChannelAccount)).ToList();
        Assert.Equal(new[] { "Create", "Update", "Update" }, channel.Select(r => r.Action));
        var credentialChanges = channel.Select(r => AuditCapture.ParseChanges(r.Changes).Single(c => c.Field == nameof(ChannelAccount.Credentials))).ToList();
        Assert.Equal(new AuditChange("Credentials", null, AuditCapture.RedactedValue), credentialChanges[0]);
        Assert.Equal(new AuditChange("Credentials", AuditCapture.RedactedValue, AuditCapture.RedactedValue), credentialChanges[1]); // changed
        Assert.Equal(new AuditChange("Credentials", AuditCapture.RedactedValue, null), credentialChanges[2]);                       // cleared
        Assert.Contains(AuditCapture.ParseChanges(channel[0].Changes), c => c.Field == "Name" && c.New == Prefix + "WhatsApp");

        var everything = string.Join("\n", rows.Select(r => r.Changes));
        Assert.DoesNotContain(firstProtected!, everything);
        Assert.DoesNotContain("first-token", everything);
        Assert.DoesNotContain("second-token", everything);
    }

    // ---- helpers ----

    private Task<Guid> NewChannelAccount(string tenant, ChannelType type, string? external = null, string? credentials = null) =>
        _api.WithDb(tenant, async db =>
        {
            var account = new ChannelAccount
            {
                Id = Guid.NewGuid(), ChannelType = type, Name = Prefix + type, ExternalAccountId = external, Credentials = credentials, CreatedBy = "0",
            };
            db.Add(account);
            await db.SaveChangesAsync();
            return account.Id;
        });

    private Task<Guid> NewConversation(string tenant, Guid account, string thread, string createdBy = "0") =>
        _api.WithDb(tenant, async db =>
        {
            var conversation = new Conversation
            {
                Id = Guid.NewGuid(), ChannelAccountId = account, ExternalThreadId = thread, CustomerHandle = "+15550001111",
                CustomerDisplayName = "Test Customer", CreatedBy = createdBy,
            };
            db.Add(conversation);
            await db.SaveChangesAsync();
            return conversation.Id;
        });

    private static ConversationMessage Message(Guid account, Guid conversation, MessageDirection direction, string? external, string body,
        MessageDeliveryStatus status, string? author = null) => new()
    {
        Id = Guid.NewGuid(), ChannelAccountId = account, ConversationId = conversation, Direction = direction, ExternalMessageId = external,
        Body = body, SenderHandle = direction == MessageDirection.Inbound ? "+15550001111" : null, AuthorUserId = author,
        DeliveryStatus = status, CreatedBy = "0",
    };

    private Task<int> AddMessage(string tenant, Guid account, Guid conversation, string? external) =>
        _api.WithDb(tenant, db =>
        {
            db.Add(Message(account, conversation, MessageDirection.Inbound, external, "hello", MessageDeliveryStatus.Received));
            return db.SaveChangesAsync();
        });

    /// <summary>A Lead, Contact or Opportunity made with its constructor's defaults (they are only link targets here).</summary>
    private Task<Guid> NewRecord<T>() where T : BuildingBlocks.Core.Model.Aggregate<Guid> =>
        _api.WithDb(Tenant, async db =>
        {
            var ctor = typeof(T).GetConstructors().OrderByDescending(c => c.GetParameters().Length).First();
            var nullability = new System.Reflection.NullabilityInfoContext();
            var args = ctor.GetParameters()
                .Select(p => p.ParameterType == typeof(string)
                        ? nullability.Create(p).WriteState == System.Reflection.NullabilityState.Nullable ? null : (object)$"t-conv {typeof(T).Name}"
                    : p.ParameterType.IsValueType && Nullable.GetUnderlyingType(p.ParameterType) is null ? Activator.CreateInstance(p.ParameterType)
                    : null)
                .ToArray();
            var record = (T)ctor.Invoke(args);
            record.Id = Guid.NewGuid();
            record.CreatedBy = Manager;
            db.Add(record);
            await db.SaveChangesAsync();
            return record.Id;
        });

    private async Task<Guid> NewAccountThroughApi()
    {
        using var request = new HttpRequestMessage(HttpMethod.Post, $"/api/{Tenant}/CRM/Accounts/v1")
        {
            Content = JsonContent.Create(new { name = $"t-conv account {Guid.NewGuid():N}" }),
        };
        request.Headers.Authorization = new AuthenticationHeaderValue("Bearer", _api.Token(userId: Manager));
        using var response = await _api.CreateClient().SendAsync(request);
        var text = await response.Content.ReadAsStringAsync();
        Assert.True(response.StatusCode == HttpStatusCode.OK, text);
        using var json = JsonDocument.Parse(text);
        return json.RootElement.GetProperty("id").GetGuid();
    }

    private Task<int> Link(Guid conversation, Guid lead, Guid contact, Guid account, Guid opportunity) =>
        _api.WithDb(Tenant, async db =>
        {
            var c = await db.Set<Conversation>().SingleAsync(x => x.Id == conversation);
            (c.LeadId, c.ContactId, c.AccountId, c.OpportunityId) = (lead, contact, account, opportunity);
            return await db.SaveChangesAsync();
        });

    private Task<(Guid?, Guid?, Guid?, Guid?)> Links(Guid conversation) =>
        _api.WithDb(Tenant, async db =>
        {
            var c = await db.Set<Conversation>().AsNoTracking().SingleAsync(x => x.Id == conversation);
            return (c.LeadId, c.ContactId, c.AccountId, c.OpportunityId);
        });
}
