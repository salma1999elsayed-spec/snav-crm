using System.Net;
using System.Net.Http.Headers;
using System.Net.Http.Json;
using System.Text.Json;
using CRM.Audit;
using CRM.Auth;
using CRM.Tenants;
using BuildingBlocks.Tenancy;
using Microsoft.AspNetCore.Builder;
using Microsoft.AspNetCore.Hosting;
using Microsoft.AspNetCore.Identity;
using Microsoft.AspNetCore.TestHost;
using Microsoft.Data.SqlClient;
using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.DependencyInjection;

namespace MyCrm.IntegrationTests;

/// <summary>
/// The API with a dev password, high sign-in and sign-up limits, and every request coming from <see cref="ClientIp"/>
/// (TestServer has no remote address of its own).
/// </summary>
public sealed class CrmApiAuditFactory : CrmApiFactory
{
    public const string ClientIp = "203.0.113.7";

    protected override IReadOnlyDictionary<string, string> ExtraSettings { get; } = new Dictionary<string, string>
    {
        ["DevAuth__UserPassword"] = CrmApiSignInFactory.DevPassword,
        ["Authentication__AuthRequestsPerMinute"] = "1000",
        ["Signup__PerHourPerIp"] = "1000",
    };

    protected override void ConfigureWebHost(IWebHostBuilder builder) =>
        builder.ConfigureTestServices(services => services.AddSingleton<IStartupFilter, FixedClientIp>());

    private sealed class FixedClientIp : IStartupFilter
    {
        public Action<IApplicationBuilder> Configure(Action<IApplicationBuilder> next) => app =>
        {
            app.Use((context, call) =>
            {
                context.Connection.RemoteIpAddress = IPAddress.Parse(ClientIp);
                return call(context);
            });
            next(app);
        };
    }
}

/// <summary>
/// CRM.AuditLog (step 1): record changes captured on save in the same transaction, sign-in events, tenant isolation,
/// append-only in EF and in SQL, nothing from seeding. Audit rows can never be deleted, so every test finds its rows
/// by markers of its own (a new record id, user or tenant), never by counting the table.
/// </summary>
public sealed class AuditLogTests : IClassFixture<CrmApiAuditFactory>
{
    private const string Tenant = CrmApiFactory.DevTenant;
    private const string Manager = CrmApiFactory.ManagerId;

    private readonly CrmApiAuditFactory _api;
    private readonly HttpClient _client;

    public AuditLogTests(CrmApiAuditFactory api)
    {
        _api = api;
        _client = api.CreateClient();
    }

    // ---- capture ----

    [Fact]
    public async Task Create_update_and_delete_each_write_one_row_with_the_actor_ip_and_changes()
    {
        var name = Marker("audit-account");
        var id = await CreateAccount(Tenant, _api.Token(), name, "first@example.com");

        var created = Assert.Single(await RowsFor(Tenant, "Account", id));
        Assert.Equal(AuditActions.Create, created.Action);
        Assert.Equal(Tenant, created.TenantId);
        Assert.Equal(AuditActorTypes.User, created.ActorType);
        Assert.Equal(Manager, created.ActorId);
        Assert.Equal(Manager, created.CreatedBy);
        Assert.Equal("manager@example.com", created.ActorEmail);
        Assert.Equal("Dev Sales Manager", created.ActorName);
        Assert.Equal(CrmApiAuditFactory.ClientIp, created.IpAddress);
        Assert.False(string.IsNullOrEmpty(created.CorrelationId));
        Assert.Null(created.LastModified);
        var createdChanges = AuditCapture.ParseChanges(created.Changes);
        Assert.Contains(new AuditChange("Name", null, name), createdChanges);
        Assert.Contains(new AuditChange("Email", null, "first@example.com"), createdChanges);
        Assert.Contains(new AuditChange("OwnerId", null, Manager), createdChanges); // stamped owner: a real value of the record
        Assert.DoesNotContain(createdChanges, c => c.Field is "TenantId" or "CreatedBy" or "CreatedAt" or "Id");

        using (var update = await Send(HttpMethod.Put, $"/api/{Tenant}/CRM/Accounts/v1", _api.Token(),
                   new { id, name = name + " renamed", email = "first@example.com", ownerName = Manager }))
        {
            Assert.Equal(HttpStatusCode.OK, update.StatusCode);
        }
        var updated = (await RowsFor(Tenant, "Account", id)).Single(r => r.Action == AuditActions.Update);
        // Only the field that really changed: not LastModified*, not the unchanged e-mail.
        Assert.Equal(new[] { new AuditChange("Name", name, name + " renamed") }, AuditCapture.ParseChanges(updated.Changes));
        Assert.Equal(Manager, updated.ActorId);

        using (var delete = await Send(HttpMethod.Delete, $"/api/{Tenant}/CRM/Accounts/v1/{id}", _api.Token()))
        {
            Assert.Equal(HttpStatusCode.OK, delete.StatusCode);
        }
        var rows = await RowsFor(Tenant, "Account", id);
        Assert.Equal(new[] { AuditActions.Create, AuditActions.Update, AuditActions.Delete }, rows.Select(r => r.Action).ToArray());
        Assert.Equal(new[] { new AuditChange("Name", name + " renamed", null) }, AuditCapture.ParseChanges(rows[2].Changes));
        Assert.Equal(id.ToString(), rows[2].EntityId);
    }

    [Fact]
    public async Task An_update_that_changes_nothing_writes_no_row()
    {
        var name = Marker("audit-noop");
        var id = await CreateAccount(Tenant, _api.Token(), name, "same@example.com");
        try
        {
            // The whole record as the client sends it (a PUT without ownerName would clear it: a real change).
            using var update = await Send(HttpMethod.Put, $"/api/{Tenant}/CRM/Accounts/v1", _api.Token(),
                new { id, name, email = "same@example.com", ownerName = Manager });
            Assert.Equal(HttpStatusCode.OK, update.StatusCode);

            Assert.Equal(new[] { AuditActions.Create }, (await RowsFor(Tenant, "Account", id)).Select(r => r.Action).ToArray());
        }
        finally
        {
            using var _ = await Send(HttpMethod.Delete, $"/api/{Tenant}/CRM/Accounts/v1/{id}", _api.Token());
        }
    }

    [Fact]
    public async Task Audit_rows_roll_back_with_the_change_they_describe()
    {
        var id = Guid.NewGuid();
        var insideTransaction = await _api.WithDb(async db =>
        {
            await using var transaction = await db.Database.BeginTransactionAsync();
            db.Add(new CRM.Models.Contact(null, null, null, Marker("audit-rollback"), null, null, null, null, null, null) { Id = id });
            await db.SaveChangesAsync();
            var seen = await db.Set<AuditLog>().CountAsync(a => a.EntityName == "Contact" && a.EntityId == id.ToString());
            await transaction.RollbackAsync();
            return seen;
        });

        Assert.Equal(1, insideTransaction); // written by the same save, in the same transaction
        Assert.Empty(await RowsFor(Tenant, "Contact", id));
        Assert.Equal(0, await _api.WithDb(db => db.Set<CRM.Models.Contact>().CountAsync(c => c.Id == id)));
    }

    [Fact]
    public async Task Work_outside_a_request_is_audited_as_the_system()
    {
        var id = Guid.NewGuid();
        await _api.WithDb(async db => // a background job: tenant scope, no request, no user
        {
            db.Add(new CRM.Models.Contact(null, null, null, Marker("audit-job"), null, null, null, null, null, null) { Id = id });
            await db.SaveChangesAsync();
            db.Remove(await db.Set<CRM.Models.Contact>().SingleAsync(c => c.Id == id));
            return await db.SaveChangesAsync();
        });

        var rows = await RowsFor(Tenant, "Contact", id);
        Assert.Equal(new[] { AuditActions.Create, AuditActions.Delete }, rows.Select(r => r.Action).ToArray());
        Assert.All(rows, r =>
        {
            Assert.Equal(AuditActorTypes.System, r.ActorType);
            Assert.Null(r.ActorId);
            Assert.Null(r.IpAddress);
            Assert.Equal("0", r.CreatedBy);
        });
    }

    [Fact]
    public async Task Record_history_and_other_system_logs_are_not_audited()
    {
        var recordId = Guid.NewGuid();
        await _api.WithDb(db =>
        {
            CRM.RecordHistory.RecordHistoryLog.Track(db, "Account", recordId, "Stage", "Old", "New", Manager);
            return db.SaveChangesAsync();
        });

        var historyIds = await _api.WithDb(db => db.Set<CRM.Models.RecordHistory>()
            .Where(h => h.RecordId == recordId).Select(h => h.Id.ToString()).ToListAsync());
        Assert.Single(historyIds);
        Assert.Equal(0, await _api.WithDb(db => db.Set<AuditLog>().IgnoreQueryFilters()
            .CountAsync(a => a.EntityName == "RecordHistory" && historyIds.Contains(a.EntityId!))));
    }

    // ---- tenant isolation ----

    [Fact]
    public async Task Each_tenant_sees_only_its_own_rows_admins_included()
    {
        var devId = await CreateAccount(Tenant, _api.Token(), Marker("audit-dev"));
        var secondAdmin = _api.Token(tenantId: CrmApiFactory.SecondDevTenant, userId: Guid.NewGuid().ToString(), roles: "CRM.Admin");
        var secondId = await CreateAccount(CrmApiFactory.SecondDevTenant, secondAdmin, Marker("audit-second"));
        try
        {
            Assert.Single(await RowsFor(Tenant, "Account", devId));
            Assert.Single(await RowsFor(CrmApiFactory.SecondDevTenant, "Account", secondId));
            // Through the tenant filter, neither tenant sees the other's rows, even by id.
            Assert.Empty(await RowsFor(CrmApiFactory.SecondDevTenant, "Account", devId));
            Assert.Empty(await RowsFor(Tenant, "Account", secondId));
            Assert.Equal(CrmApiFactory.SecondDevTenant, (await AllTenants(r => r.EntityId == secondId.ToString())).Single().TenantId);
        }
        finally
        {
            using var a = await Send(HttpMethod.Delete, $"/api/{Tenant}/CRM/Accounts/v1/{devId}", _api.Token());
            using var b = await Send(HttpMethod.Delete, $"/api/{CrmApiFactory.SecondDevTenant}/CRM/Accounts/v1/{secondId}", secondAdmin);
        }
    }

    [Fact]
    public async Task A_token_used_on_another_tenants_url_is_refused_and_writes_nothing()
    {
        var name = Marker("audit-mismatch");
        var devAdmin = _api.Token(roles: "CRM.Admin");
        using var response = await Send(HttpMethod.Post, $"/api/{CrmApiFactory.SecondDevTenant}/CRM/Accounts/v1", devAdmin, new { name });

        Assert.Equal(HttpStatusCode.Forbidden, response.StatusCode);
        Assert.Contains("TenantMismatch", await response.Content.ReadAsStringAsync());
        Assert.Empty(await AllTenants(r => r.Changes!.Contains(name)));
    }

    [Fact]
    public async Task An_audit_row_cannot_be_written_without_its_tenant()
    {
        // No request and no tenant scope: there is no tenant to write for.
        var none = await Assert.ThrowsAsync<InvalidOperationException>(() => _api.WithServices(sp =>
        {
            var db = sp.GetRequiredService<CRM.Data.ApplicationDbContext>();
            db.Add(AuditCapture.NewRow(AuditActions.Export, AuditActor.NoRequest, null, null, null, DateTime.UtcNow));
            return db.SaveChangesAsync();
        }));
        Assert.Contains("no current tenant", none.Message);

        // Working for one tenant, a row claiming another is refused.
        var other = await Assert.ThrowsAsync<InvalidOperationException>(() => _api.WithDb(db =>
        {
            var row = AuditCapture.NewRow(AuditActions.Export, AuditActor.NoRequest, null, null, null, DateTime.UtcNow);
            row.TenantId = CrmApiFactory.SecondDevTenant;
            db.Add(row);
            return db.SaveChangesAsync();
        }));
        Assert.Contains("while working for tenant", other.Message);
    }

    // ---- append-only ----

    [Fact]
    public async Task The_context_refuses_to_change_or_delete_an_audit_row()
    {
        var id = await CreateAccount(Tenant, _api.Token(), Marker("audit-immutable-ef"));
        var rowId = (await RowsFor(Tenant, "Account", id)).Single().Id;

        var change = await Assert.ThrowsAsync<InvalidOperationException>(() => _api.WithDb(async db =>
        {
            (await db.Set<AuditLog>().SingleAsync(a => a.Id == rowId)).ActorName = "someone else";
            return await db.SaveChangesAsync();
        }));
        Assert.Contains("append-only", change.Message);

        var delete = await Assert.ThrowsAsync<InvalidOperationException>(() => _api.WithDb(async db =>
        {
            db.Remove(await db.Set<AuditLog>().SingleAsync(a => a.Id == rowId));
            return await db.SaveChangesAsync();
        }));
        Assert.Contains("append-only", delete.Message);

        var row = (await RowsFor(Tenant, "Account", id)).Single();
        Assert.Equal("Dev Sales Manager", row.ActorName);
        Assert.Null(row.LastModified);
    }

    [Fact]
    public async Task Sql_cannot_update_or_delete_an_audit_row()
    {
        var id = await CreateAccount(Tenant, _api.Token(), Marker("audit-immutable-sql"));
        var rowId = (await RowsFor(Tenant, "Account", id)).Single().Id;

        var attempts = new Func<CRM.Data.ApplicationDbContext, Task<int>>[]
        {
            db => db.Database.ExecuteSqlInterpolatedAsync($"UPDATE CRM.AuditLog SET ActorName = N'x' WHERE Id = {rowId}"),
            db => db.Database.ExecuteSqlInterpolatedAsync($"DELETE FROM CRM.AuditLog WHERE Id = {rowId}"),
            db => db.Set<AuditLog>().Where(a => a.Id == rowId).ExecuteUpdateAsync(s => s.SetProperty(a => a.Action, "Changed")),
            db => db.Set<AuditLog>().Where(a => a.Id == rowId).ExecuteDeleteAsync(),
        };
        foreach (var attempt in attempts)
        {
            var error = await Assert.ThrowsAsync<SqlException>(() => _api.WithDb(attempt));
            Assert.Contains("append-only", error.Message);
        }

        var row = (await RowsFor(Tenant, "Account", id)).Single();
        Assert.Equal(AuditActions.Create, row.Action);
        Assert.Equal("Dev Sales Manager", row.ActorName);
    }

    // ---- sign-in events ----

    [Fact]
    public async Task Sign_in_and_sign_out_are_audited_once_and_refreshes_not_at_all()
    {
        var (userId, email, password) = await CreateUser();
        try
        {
            var tokens = await Tokens(await Login(email, password));
            using (var refresh = await _client.PostAsJsonAsync("/api/auth/refresh", new { refreshToken = tokens.RefreshToken }))
            {
                Assert.Equal(HttpStatusCode.OK, refresh.StatusCode);
                tokens = await Tokens(refresh);
            }
            for (var i = 0; i < 2; i++) // the second sign-out ends nothing: not audited again
            {
                using var logout = await _client.PostAsJsonAsync("/api/auth/logout", new { refreshToken = tokens.RefreshToken });
                Assert.Equal(HttpStatusCode.NoContent, logout.StatusCode);
            }

            var rows = await ActorRows(userId);
            Assert.Equal(new[] { AuditActions.Login, AuditActions.Logout }, rows.Select(r => r.Action).ToArray());
            Assert.All(rows, r =>
            {
                Assert.Equal(Tenant, r.TenantId);
                Assert.Equal(AuditActorTypes.User, r.ActorType);
                Assert.Equal(email, r.ActorEmail);
                Assert.Equal("Audit Test User", r.ActorName);
                Assert.Equal(CrmApiAuditFactory.ClientIp, r.IpAddress);
                Assert.Null(r.EntityName);
                Assert.Null(r.Changes);
            });
        }
        finally
        {
            await DeleteUser(email);
        }
    }

    [Fact]
    public async Task Failed_sign_ins_of_a_known_user_are_audited_with_the_reason()
    {
        var (userId, email, password) = await CreateUser();
        try
        {
            for (var i = 0; i < 5; i++) // the fifth locks the account
            {
                using var wrong = await Login(email, "wrong-password-" + i);
                Assert.Equal(HttpStatusCode.Unauthorized, wrong.StatusCode);
            }
            using (var locked = await Login(email, password))
            {
                Assert.Equal(HttpStatusCode.Unauthorized, locked.StatusCode);
            }

            var rows = await ActorRows(userId);
            Assert.Equal(6, rows.Count);
            Assert.All(rows, r => Assert.Equal(AuditActions.LoginFailed, r.Action));
            var wrongPassword = new AuditChange("Reason", null, SignInService.LoginFailureReasons.WrongPassword);
            foreach (var row in rows.Take(4))
            {
                Assert.Equal(new[] { wrongPassword }, AuditCapture.ParseChanges(row.Changes));
            }
            Assert.Equal(new[] { wrongPassword, new AuditChange("LockedOut", null, "true") }, AuditCapture.ParseChanges(rows[4].Changes));
            Assert.Equal(new[] { new AuditChange("Reason", null, SignInService.LoginFailureReasons.LockedOut) },
                AuditCapture.ParseChanges(rows[5].Changes));
        }
        finally
        {
            await DeleteUser(email);
        }
    }

    [Fact]
    public async Task An_unknown_email_or_a_user_of_an_unknown_tenant_writes_nothing()
    {
        var unknown = $"nobody-{Guid.NewGuid():N}@example.com";
        using (var response = await Login(unknown, "whatever-password-1"))
        {
            Assert.Equal(HttpStatusCode.Unauthorized, response.StatusCode);
        }
        Assert.Empty(await AllTenants(r => r.ActorEmail == unknown));

        var (userId, email, password) = await CreateUser(CrmApiFactory.OtherTenant); // not in the tenant table
        try
        {
            using var response = await Login(email, password);
            Assert.Equal(HttpStatusCode.Forbidden, response.StatusCode);
            Assert.Empty(await AllTenants(r => r.ActorId == userId));
        }
        finally
        {
            await DeleteUser(email);
        }
    }

    // ---- seeding ----

    [Fact]
    public async Task Seeding_a_new_workspace_writes_no_rows_and_signing_in_before_activation_is_audited()
    {
        var id = Guid.NewGuid().ToString("N")[..12];
        var (email, slug, password) = ($"audit-signup-{id}@example.com", $"t-audit-{id}", "Audit-signup-Passw0rd!");
        string? tenantId = null;
        try
        {
            using (var signup = await _client.PostAsJsonAsync("/api/auth/signup",
                       new { companyName = $"Audit {id}", slug, email, password, displayName = "Audit Owner" }))
            {
                Assert.Equal(HttpStatusCode.Accepted, signup.StatusCode);
            }
            tenantId = (await _api.WithServices(sp => sp.GetRequiredService<CRM.Data.ApplicationDbContext>()
                .Set<TenantRecord>().AsNoTracking().SingleAsync(t => t.Slug == slug))).Id.ToString();

            // Signup seeded the workspace (reference data rows exist) without a single audit row.
            Assert.True(await _api.WithDb(tenantId, db => db.Set<CRM.Models.AccountType>().CountAsync()) > 0);
            Assert.Empty(await AllTenants(r => r.TenantId == tenantId));

            using (var login = await Login(email, password)) // the workspace is still PendingVerification
            {
                Assert.Equal(HttpStatusCode.Forbidden, login.StatusCode);
            }
            var row = Assert.Single(await AllTenants(r => r.TenantId == tenantId));
            Assert.Equal(AuditActions.LoginFailed, row.Action);
            Assert.Equal(email, row.ActorEmail);
            Assert.Equal(new[] { new AuditChange("Reason", null, SignInService.LoginFailureReasons.TenantInactive) },
                AuditCapture.ParseChanges(row.Changes));
        }
        finally
        {
            await _api.WithServices(async sp => // as SignupTests: the leftover workspace is never active
            {
                var users = sp.GetRequiredService<UserManager<AppUser>>();
                if (await users.FindByEmailAsync(email) is { } user)
                {
                    await sp.GetRequiredService<TenantDirectory>().SetStatusAsync(user.TenantId, TenantStatus.Suspended);
                    await users.DeleteAsync(user);
                }
                return 0;
            });
        }
    }

    // ---- helpers ----

    private sealed record TokenPair(string AccessToken, string RefreshToken);

    private static string Marker(string prefix) => $"{prefix}-{Guid.NewGuid():N}"[..Math.Min(prefix.Length + 33, 90)];

    private async Task<HttpResponseMessage> Send(HttpMethod method, string url, string token, object? body = null)
    {
        using var request = new HttpRequestMessage(method, url);
        request.Headers.Authorization = new AuthenticationHeaderValue("Bearer", token);
        if (body is not null)
        {
            request.Content = JsonContent.Create(body);
        }
        return await _client.SendAsync(request);
    }

    private async Task<Guid> CreateAccount(string tenantId, string token, string name, string? email = null)
    {
        using var response = await Send(HttpMethod.Post, $"/api/{tenantId}/CRM/Accounts/v1", token, new { name, email });
        var text = await response.Content.ReadAsStringAsync();
        Assert.True(response.StatusCode == HttpStatusCode.OK, text);
        using var json = JsonDocument.Parse(text);
        return json.RootElement.GetProperty("id").GetGuid();
    }

    /// <summary>One record's rows as <paramref name="tenantId"/> sees them (tenant filter on), oldest first.</summary>
    private Task<List<AuditLog>> RowsFor(string tenantId, string entityName, Guid id) =>
        _api.WithDb(tenantId, db => db.Set<AuditLog>().AsNoTracking()
            .Where(a => a.EntityName == entityName && a.EntityId == id.ToString())
            .OrderBy(a => a.CreatedAt).ToListAsync());

    /// <summary>Rows of every tenant (tenant filter off), oldest first.</summary>
    private Task<List<AuditLog>> AllTenants(System.Linq.Expressions.Expression<Func<AuditLog, bool>> where) =>
        _api.WithDb(db => db.Set<AuditLog>().IgnoreQueryFilters().AsNoTracking().Where(where).OrderBy(a => a.CreatedAt).ToListAsync());

    private Task<List<AuditLog>> ActorRows(string userId) => AllTenants(a => a.ActorId == userId);

    private Task<HttpResponseMessage> Login(string email, string password) =>
        _client.PostAsJsonAsync("/api/auth/login", new { email, password });

    private static async Task<TokenPair> Tokens(HttpResponseMessage response)
    {
        Assert.Equal(HttpStatusCode.OK, response.StatusCode);
        return (await response.Content.ReadFromJsonAsync<TokenPair>(new JsonSerializerOptions(JsonSerializerDefaults.Web)))!;
    }

    private Task<(string UserId, string Email, string Password)> CreateUser(string tenantId = Tenant) =>
        _api.WithServices(async sp =>
        {
            var email = $"audit-test-{Guid.NewGuid():N}@example.com";
            var password = $"Pw-{Guid.NewGuid():N}";
            var user = new AppUser
            {
                UserName = email,
                Email = email,
                EmailConfirmed = true,
                TenantId = tenantId,
                UserType = UserType.InternalStaff,
                DisplayName = "Audit Test User",
            };
            var result = await sp.GetRequiredService<UserManager<AppUser>>().CreateAsync(user, password);
            Assert.True(result.Succeeded, string.Join("; ", result.Errors.Select(e => e.Description)));
            return (user.Id, email, password);
        });

    private Task DeleteUser(string email) =>
        _api.WithServices(async sp =>
        {
            var users = sp.GetRequiredService<UserManager<AppUser>>();
            if (await users.FindByEmailAsync(email) is { } user)
            {
                await users.DeleteAsync(user);
            }
            return 0;
        });
}
