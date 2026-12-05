using Bogus;
using CRM.Data;
using CRM.Models;
using Microsoft.EntityFrameworkCore;

// Outside the CRM namespace on purpose: inside it, CRM.Account, CRM.Task, CRM.Case... are namespaces and hide the
// entity types of the same name (the same reason CRMSeeder lives in GNavCRM.Data).
namespace DevSeed;

/// <summary>The "DevSeed" section: which tenants get the fake data. Read only in Development.</summary>
public sealed class DevSeedOptions
{
    public const string SectionName = "DevSeed";
    public bool Enabled { get; set; }

    /// <summary>Tenants that get the fake data; each must also be listed in the "Tenants" section.</summary>
    public List<string> TenantIds { get; set; } = new();
}

/// <summary>
/// Fake data for local development: 2 users, ~50 accounts, ~100 contacts, ~150 leads in every status, ~40
/// opportunities across the stages with products and amounts, a few campaigns, cases and activities. Registered only
/// in Development and run only for the tenants in <see cref="DevSeedOptions.TenantIds"/>, after
/// <see cref="GNavCRM.Data.CRMSeeder"/> (it uses that seeder's lookups). Idempotent: nothing is written when the
/// tenant already has DEV- accounts, and everything is written in one SaveChanges, so a failed run leaves nothing
/// half-seeded.
/// <para>
/// Everything is invented (Bogus, with a fixed seed per tenant, so every run makes the same records for a tenant):
/// e-mail addresses and web sites are on example.com (reserved for documentation), phone numbers in the fictional
/// 555-01xx range.
/// </para>
/// <para>
/// All tenants share one database, so the seed differs per tenant (otherwise two tenants would get the same primary
/// keys), and product codes carry a tenant tag because the Product.Code index is unique across tenants.
/// </para>
/// </summary>
public sealed class DevDataSeeder : IDataSeeder
{
    public const string CodePrefix = "DEV-";

    /// <summary>The two seeded users' ids, as the identity provider would send them in the token's "sub".</summary>
    public static readonly string SalesManagerUserId = "0d5e7a01-0000-4000-8000-000000000001";
    public static readonly string SalesRepUserId = "0d5e7a01-0000-4000-8000-000000000002";

    private const int Seed = 20261126;

    private readonly ApplicationDbContext _context;
    private readonly DevSeedOptions _options;
    private readonly ILogger<DevDataSeeder> _logger;

    public DevDataSeeder(ApplicationDbContext context, Microsoft.Extensions.Options.IOptions<DevSeedOptions> options, ILogger<DevDataSeeder> logger)
    {
        _context = context;
        _options = options.Value;
        _logger = logger;
    }

    public async System.Threading.Tasks.Task SeedAllAsync(CancellationToken cancellationToken = default)
    {
        var tenant = _context.CurrentTenantId;
        if (!_options.Enabled || string.IsNullOrWhiteSpace(tenant)
            || !_options.TenantIds.Any(id => string.Equals(id?.Trim(), tenant, StringComparison.OrdinalIgnoreCase)))
            return;

        if (await _context.Set<Account>().AnyAsync(a => a.Code != null && a.Code.StartsWith(CodePrefix), cancellationToken))
        {
            _logger.LogInformation("Dev seed: tenant {TenantId} already has the dev data; skipped", tenant);
            return;
        }

        var lookups = await Lookups.LoadAsync(_context, cancellationToken);
        var f = new Faker("en") { Random = new Randomizer(TenantSeed(tenant)) };
        var tenantTag = TenantTag(tenant);
        var now = DateTime.UtcNow.Date;
        var users = new[] { SalesManagerUserId, SalesRepUserId };
        var counts = new Dictionary<string, int>();
        void Add<T>(IEnumerable<T> items) where T : class
        {
            var list = items.ToList();
            _context.Set<T>().AddRange(list);
            counts[typeof(T).Name] = list.Count;
        }

        // ---- users: a sales manager and a rep who reports to them ----
        Add(new[]
        {
            new CRM.UserManagement.Models.UserManagement { Id = f.Random.Guid(), UserId = SalesManagerUserId, CreatedBy = SalesManagerUserId },
            new CRM.UserManagement.Models.UserManagement { Id = f.Random.Guid(), UserId = SalesRepUserId, ManagerUserId = SalesManagerUserId, CreatedBy = SalesManagerUserId },
        });

        // ---- products and the standard price book ----
        var families = new[] { "Software", "Hardware", "Services", "Training", "Support" };
        var products = Enumerable.Range(1, 15).Select(i =>
        {
            var family = families[(i - 1) % families.Length];
            var p = new Product($"{CodePrefix}PRD-{tenantTag}-{i:00000}", $"{f.Commerce.ProductAdjective()} {f.Commerce.Product()} {family}",
                f.Commerce.ProductDescription(), null, family, isActive: i != 15)
            { Id = f.Random.Guid(), Sku = $"SKU-{f.Random.AlphaNumeric(8).ToUpperInvariant()}" };
            Stamp(p, f, users, now, maxDaysAgo: 365);
            return p;
        }).ToList();
        var priceBook = new PriceBook($"{CodePrefix}PB-00001", "Dev Standard Price Book", "USD", isActive: true, isStandard: true)
        { Id = f.Random.Guid(), Description = "Fake prices for local development" };
        Stamp(priceBook, f, users, now, maxDaysAgo: 365);
        var entries = products.Select(p =>
        {
            var e = new PricebookEntry(priceBook.Id, p.Id, Math.Round(f.Random.Decimal(50, 5000), 2), p.IsActive) { Id = f.Random.Guid() };
            Stamp(e, f, users, now, maxDaysAgo: 365);
            return e;
        }).ToList();
        Add(products);
        Add(new[] { priceBook });
        Add(entries);

        // ---- campaigns ----
        var campaignTypes = new[] { "Email", "Webinar", "Conference", "Advertisement", "Direct Mail" };
        var campaignStatuses = new[] { "Planned", "In Progress", "In Progress", "Completed", "Aborted" };
        var campaigns = Enumerable.Range(1, 5).Select(i =>
        {
            var start = now.AddDays(f.Random.Int(-120, 30));
            var budget = Math.Round(f.Random.Decimal(2000, 50000), 2);
            var status = campaignStatuses[i - 1];
            var c = new Campaign($"{f.Commerce.ProductAdjective()} {campaignTypes[i - 1]} {start:yyyy}", campaignTypes[i - 1], status,
                start, start.AddDays(f.Random.Int(14, 90)), f.Lorem.Sentence(), null, budget,
                status is "Completed" or "In Progress" ? Math.Round(budget * f.Random.Decimal(0.3m, 1.1m), 2) : null,
                Math.Round(budget * f.Random.Decimal(2, 8), 2), f.Random.Int(100, 5000), isActive: status != "Aborted")
            { Id = f.Random.Guid() };
            Stamp(c, f, users, now, maxDaysAgo: 150);
            return c;
        }).ToList();
        Add(campaigns);

        // ---- accounts ----
        var accounts = Enumerable.Range(1, 50).Select(i =>
        {
            var name = f.Company.CompanyName();
            var slug = Slug(name);
            var a = new Account($"{CodePrefix}ACC-{i:00000}", Truncate(name, 100), null, $"info@{slug}.example.com", Phone(f), Phone(f),
                $"https://www.{slug}.example.com", f.Address.StreetAddress(), f.Company.CatchPhrase(), f.Random.Int(5, 5000),
                Math.Round(f.Random.Decimal(100_000, 250_000_000), 0), f.Name.FullName(), f.Name.FullName(), f.Name.FullName(),
                f.Name.FullName(), f.Name.FullName(), null, null, f.Name.FullName(), null, null, null, null, null,
                f.PickRandom(lookups.AccountTypes), f.PickRandom(lookups.Sectors))
            {
                Id = f.Random.Guid(),
                Name = name,
                IndustryId = f.PickRandom(lookups.Industries),
                AccountClassificationId = f.PickRandom(lookups.AccountClassifications),
                AccountLifecycleStatusId = f.PickRandom(lookups.AccountLifecycleStatuses),
                BillingStreet = f.Address.StreetAddress(), BillingCity = f.Address.City(), BillingState = f.Address.State(),
                BillingZip = f.Address.ZipCode(), BillingCountry = f.Address.Country(),
            };
            a.ShippingStreet = a.BillingStreet; a.ShippingCity = a.BillingCity; a.ShippingState = a.BillingState;
            a.ShippingZip = a.BillingZip; a.ShippingCountry = a.BillingCountry;
            if (i % 12 == 0) { a.IsActive = false; a.DeactivationReason = "Merged with another account"; a.DeactivatedAt = now.AddDays(-f.Random.Int(1, 60)); }
            Stamp(a, f, users, now, maxDaysAgo: 400);
            return a;
        }).ToList();
        // A few subsidiaries, so the account hierarchy has something to show.
        for (var i = 45; i < 50; i++) accounts[i].ParentAccountId = accounts[i - 45].Id;
        Add(accounts);

        // ---- contacts: two per account on average ----
        var positions = new[] { "CEO", "CFO", "CTO", "Head of Procurement", "Operations Manager", "IT Manager", "Buyer", "Office Manager" };
        var contacts = Enumerable.Range(1, 100).Select(i =>
        {
            var account = i <= 50 ? accounts[i - 1] : f.PickRandom(accounts);
            var first = f.Name.FirstName();
            var last = f.Name.LastName();
            var c = new Contact($"{CodePrefix}CON-{i:00000}", account.Id, f.Name.JobTitle(), $"{first} {last}",
                Email(first, last), Phone(f), f.Random.Int(100, 999).ToString(), null, Phone(f), f.PickRandom(positions))
            {
                Id = f.Random.Guid(),
                FirstName = first, LastName = last, Salutation = f.PickRandom("Mr.", "Ms.", "Mrs.", "Dr."),
                MailingStreet = f.Address.StreetAddress(), MailingCity = f.Address.City(), MailingState = f.Address.State(),
                MailingZip = f.Address.ZipCode(), MailingCountry = f.Address.Country(),
                LeadSourceId = f.PickRandom(lookups.LeadSources),
                Status = i % 25 == 0 ? "Left Company" : i % 17 == 0 ? "Inactive" : "Active",
            };
            Stamp(c, f, users, now, maxDaysAgo: 365);
            c.Owner = c.CreatedBy;
            return c;
        }).ToList();
        foreach (var a in accounts) a.PrimaryContactId = contacts.FirstOrDefault(c => c.AccountId == a.Id)?.Id;
        Add(contacts);

        // ---- leads: every status, some from campaigns ----
        var leads = Enumerable.Range(1, 150).Select(i =>
        {
            var first = f.Name.FirstName();
            var last = f.Name.LastName();
            var company = f.Company.CompanyName();
            var owner = users[i % 2];
            var l = new Lead(first, last, company, f.PickRandom("Mr.", "Ms.", "Dr."), f.Name.JobTitle(), $"https://{Slug(company)}.example.com",
                $"{CodePrefix}LEAD-{i:00000}", Truncate(f.Company.CatchPhrase(), 100), null, Math.Round(f.Random.Decimal(5_000, 500_000), 0),
                now.AddDays(f.Random.Int(-30, 180)), f.Lorem.Sentence(), Phone(f), Email(first, last), f.Address.StreetAddress(),
                f.Address.City(), f.Address.State(), f.Address.Country(), f.Address.ZipCode(), f.Commerce.Department(),
                f.Random.Int(1, 2000), Math.Round(f.Random.Decimal(50_000, 50_000_000), 0), emailOptOut: i % 20 == 0,
                f.PickRandom(lookups.LeadSources), lookups.LeadStates[i % lookups.LeadStates.Count], null, null,
                f.PickRandom(lookups.LeadTypes), owner)
            {
                Id = f.Random.Guid(),
                PrimaryCampaignId = i % 3 == 0 ? f.PickRandom(campaigns).Id : null,
                QueueId = i % 10 == 0 ? f.PickRandom(lookups.Queues) : null,
            };
            Stamp(l, f, users, now, maxDaysAgo: 200);
            l.CreatedBy = owner;
            return l;
        }).ToList();
        Add(leads);

        // ---- opportunities across the stages, with products ----
        var opportunityProducts = new List<OpportunityProduct>();
        var opportunities = Enumerable.Range(1, 40).Select(i =>
        {
            var account = f.PickRandom(accounts.Where(a => a.IsActive));
            var stage = lookups.Stages[i % lookups.Stages.Count];
            var won = stage.Description == "Closed Won";
            var lost = stage.Description == "Closed Lost";
            var owner = users[i % 2];
            var o = new Opportunity
            {
                Id = f.Random.Guid(),
                Code = $"{CodePrefix}OPP-{i:00000}",
                Name = $"{account.Name} - {f.Commerce.ProductName()}",
                Description = f.Lorem.Sentence(),
                AccountId = account.Id,
                SectorId = account.SectorId,
                OpportunityStageId = stage.Id,
                OpportunityTypeId = f.PickRandom(lookups.OpportunityTypes),
                AssignTo = owner,
                PriceBookId = priceBook.Id,
                LeadSource = f.PickRandom(lookups.LeadSourceNames),
                NextStep = won || lost ? null : f.PickRandom("Send proposal", "Schedule demo", "Follow-up call", "Negotiate terms"),
                Probability = won ? 100 : lost ? 0 : StageProbability(stage.Description),
                ForecastCategory = won ? "Closed" : lost ? "Omitted" : f.PickRandom("Pipeline", "Best Case", "Commit"),
                PrimaryCampaignId = i % 4 == 0 ? f.PickRandom(campaigns).Id : null,
            };
            Stamp(o, f, users, now, maxDaysAgo: 300);
            o.CreatedBy = owner;
            o.ExpectedCloseDate = won || lost ? o.CreatedAt.Date.AddDays(f.Random.Int(10, 90)) : now.AddDays(f.Random.Int(-10, 120));
            if (won || lost)
            {
                if (o.ExpectedCloseDate > now) o.ExpectedCloseDate = now.AddDays(-f.Random.Int(1, 20));
                o.ClosedDate = o.ExpectedCloseDate;
                o.ClosedLostCase = lost ? f.PickRandom("Price", "Lost to competitor", "No budget", "No decision") : null;
            }

            foreach (var entry in f.PickRandom(entries.Where(e => e.IsActive), f.Random.Int(1, 3)))
            {
                var line = new OpportunityProduct(o.Id, entry.Id, f.Random.Int(1, 20), entry.ListPrice, f.PickRandom(0m, 0m, 5m, 10m, 15m), null)
                { Id = f.Random.Guid() };
                Stamp(line, f, users, now, maxDaysAgo: 0);
                line.CreatedBy = owner; line.CreatedAt = o.CreatedAt;
                opportunityProducts.Add(line);
            }
            o.Amount = Math.Round(opportunityProducts.Where(p => p.OpportunityId == o.Id).Sum(p => p.TotalPrice), 2);
            return o;
        }).ToList();
        Add(opportunities);
        Add(opportunityProducts);

        // ---- cases ----
        var caseStatuses = new[] { "New", "Working", "Waiting on Customer", "Escalated", "Closed" };
        var cases = Enumerable.Range(1, 20).Select(i =>
        {
            var contact = f.PickRandom(contacts);
            var status = caseStatuses[i % caseStatuses.Length];
            var c = new Case(f.PickRandom("Cannot log in", "Invoice question", "Delivery delayed", "Feature request", "Product defect", "Upgrade help"),
                f.Lorem.Paragraph(), f.PickRandom("High", "Medium", "Low"), status, f.PickRandom("Email", "Phone", "Web"),
                contact.AccountId, contact.Id, users[i % 2])
            { Id = f.Random.Guid(), IsEscalated = status == "Escalated" };
            Stamp(c, f, users, now, maxDaysAgo: 90);
            c.SlaDueDate = c.CreatedAt.AddDays(c.Priority == "High" ? 1 : c.Priority == "Medium" ? 3 : 7);
            return c;
        }).ToList();
        Add(cases);

        // ---- activities: past ones completed, upcoming ones open ----
        var activities = Enumerable.Range(1, 40).Select(i =>
        {
            var opportunity = i % 2 == 0 ? f.PickRandom(opportunities) : null;
            var accountId = opportunity?.AccountId ?? f.PickRandom(accounts).Id;
            var start = now.AddDays(f.Random.Int(-60, 30)).AddHours(f.Random.Int(8, 17));
            var past = start < DateTime.UtcNow;
            var type = f.PickRandom(lookups.ActivityTypes);
            var a = new Activity($"{CodePrefix}ACT-{i:00000}", null, null, type.Id, past ? lookups.ActivityCompleted : lookups.ActivityOpen,
                f.PickRandom(lookups.ActivityPriorities), accountId, start, start.AddMinutes(f.PickRandom(30, 60, 90)), false,
                $"{type.Description}: {f.PickRandom("kick-off", "demo", "pricing review", "quarterly review", "contract discussion")}",
                f.Lorem.Sentence(), past ? f.Lorem.Sentence() : null, past ? f.PickRandom("Positive", "Neutral", "Needs follow-up") : null,
                null, past ? f.PickRandom("Send proposal", "Book next meeting", "None") : null, null, null, null, null)
            {
                Id = f.Random.Guid(),
                OpportunityId = opportunity?.Id,
                ContactId = contacts.FirstOrDefault(c => c.AccountId == accountId)?.Id,
                Location = f.PickRandom("Online", "Customer office", "Our office"),
            };
            Stamp(a, f, users, now, maxDaysAgo: 0);
            a.CreatedAt = (start < now ? start : now).AddDays(-f.Random.Int(1, 10));
            return a;
        }).ToList();
        Add(activities);

        await _context.SaveChangesAsync(cancellationToken);
        _logger.LogInformation("Dev seed: tenant {TenantId} seeded with {Counts}", tenant,
            string.Join(", ", counts.Select(c => $"{c.Value} {c.Key}")));
    }

    // ---- helpers ----

    private static void Stamp<T>(T entity, Faker f, string[] users, DateTime now, int maxDaysAgo) where T : BuildingBlocks.Core.Model.Aggregate<Guid>
    {
        entity.CreatedBy = f.PickRandom(users);
        entity.CreatedAt = now.AddDays(-f.Random.Int(0, maxDaysAgo)).AddMinutes(f.Random.Int(0, 600));
    }

    private static int StageProbability(string? stage) => stage switch
    {
        "Prospecting" => 10,
        "Value Proposition" => 25,
        "Perception Analysis" => 40,
        "Proposal/Price Quote" => 60,
        "Negotiation/Review" => 80,
        _ => 30,
    };

    /// <summary>The Bogus seed for a tenant: the fixed seed mixed with a stable FNV-1a hash of the tenant id
    /// (string.GetHashCode is randomised per process, so it would not give the same records on every run).</summary>
    private static int TenantSeed(string tenant)
    {
        var hash = 2166136261u;
        foreach (var ch in tenant.Trim().ToLowerInvariant())
        {
            hash = (hash ^ ch) * 16777619u;
        }
        return Seed ^ (int)hash;
    }

    /// <summary>A short tag for codes that must be unique across tenants: the tenant id's first 8 letters or digits.</summary>
    private static string TenantTag(string tenant)
    {
        var tag = new string(tenant.Where(char.IsLetterOrDigit).Take(8).ToArray()).ToUpperInvariant();
        return tag.Length > 0 ? tag : "TENANT";
    }

    private static string Phone(Faker f) => f.Phone.PhoneNumber("+1-###-555-01##");

    private static string Email(string first, string last) => $"{Slug(first)}.{Slug(last)}@example.com";

    private static string Slug(string text) =>
        new string(text.ToLowerInvariant().Where(char.IsLetterOrDigit).ToArray()) is { Length: > 0 } s ? s : "company";

    private static string Truncate(string text, int max) => text.Length <= max ? text : text[..max];

    /// <summary>The lookups CRMSeeder made, by id. The seed stops with a clear error when one is missing.</summary>
    private sealed record Lookups(
        List<Guid> AccountTypes, List<Guid> Sectors, List<Guid> Industries, List<Guid> AccountClassifications,
        List<Guid> AccountLifecycleStatuses, List<Guid> LeadSources, List<string> LeadSourceNames, List<Guid> LeadStates,
        List<Guid> LeadTypes, List<Guid> Queues, List<CRM.Models.OpportunityStage> Stages, List<Guid> OpportunityTypes,
        List<CRM.Models.ActivityType> ActivityTypes, List<Guid> ActivityPriorities, Guid ActivityOpen, Guid ActivityCompleted)
    {
        public static async System.Threading.Tasks.Task<Lookups> LoadAsync(ApplicationDbContext db, CancellationToken ct)
        {
            async System.Threading.Tasks.Task<List<Guid>> Ids<T>() where T : BuildingBlocks.Core.Model.Aggregate<Guid>
            {
                var ids = await db.Set<T>().Select(x => x.Id).OrderBy(x => x).ToListAsync(ct);
                return ids.Count > 0 ? ids : throw new InvalidOperationException($"Dev seed needs {typeof(T).Name} rows; run CRMSeeder first.");
            }
            var activityStates = await db.Set<ActivityState>().ToListAsync(ct);
            // One stage per name (the base seed has some names twice), in pipeline order.
            var stages = (await db.Set<CRM.Models.OpportunityStage>().OrderBy(s => s.Code).ToListAsync(ct))
                .GroupBy(s => s.Description).Select(g => g.First()).ToList();
            return new Lookups(
                await Ids<AccountType>(), await Ids<Sector>(), await Ids<Industry>(), await Ids<AccountClassification>(),
                await Ids<AccountLifecycleStatus>(), await Ids<LeadSource>(),
                await db.Set<LeadSource>().OrderBy(x => x.Description).Select(x => x.Description!).ToListAsync(ct),
                (await db.Set<LeadState>().OrderBy(x => x.Code).Select(x => x.Id).ToListAsync(ct)),
                await Ids<LeadType>(), await Ids<Queue>(), stages, await Ids<OpportunityType>(),
                await db.Set<CRM.Models.ActivityType>().OrderBy(x => x.Code).ToListAsync(ct), await Ids<ActivityPriority>(),
                activityStates.First(s => s.Description == "Open").Id,
                activityStates.First(s => s.Description == "Completed").Id);
        }
    }
}
