using BuildingBlocks.Core.CQRS;
using BuildingBlocks.Web;
using CRM.Data;
using Microsoft.EntityFrameworkCore;

namespace CRM.Dashboard.Features.GettingSummary.V1;

/// <summary>The filters of the totals; every one is optional (see GetSummaryRequest in the dashboard proto).</summary>
public record GetSummary(DateTime? DateFrom, DateTime? DateTo, Guid? SectorId, string? OwnerId, Guid? OpportunityStageId,
    Guid? LeadStateId, string? Country) : IQuery<SummaryResult>;

public record SummaryGroupResult(string? Key, string? Label, int Count, decimal Amount, int Converted = 0);
public record SummaryMonthResult(int Year, int Month, decimal WonAmount, decimal OpenedAmount);
public record SummaryDealResult(Guid Id, string? Name, Guid? AccountId, string? AccountName, string? Stage, decimal Amount, DateTime? CloseDate);
public record SummaryProductResult(Guid ProductId, string? Name, string? Family, decimal Quantity, decimal Revenue);
public record SummaryPriceBookResult(Guid PriceBookId, string? Name, bool IsStandard, int OpportunityCount, decimal Revenue);
public record SummaryDiscountResult(int ComparedLines, int DiscountedLines, int PremiumLines, double? AverageDeviationPct);

public record SummaryResult
{
    public int OpportunityCount { get; init; }
    public int OpenCount { get; init; }
    public decimal OpenAmount { get; init; }
    public int WonCount { get; init; }
    public decimal WonAmount { get; init; }
    public int LostCount { get; init; }
    public int PastCloseDateCount { get; init; }
    public double? AverageSalesCycleDays { get; init; }
    public List<SummaryGroupResult> PipelineByStage { get; init; } = new();
    public List<SummaryMonthResult> RevenueTrend { get; init; } = new();
    public List<SummaryDealResult> TopDeals { get; init; } = new();
    public int LeadCount { get; init; }
    public int ConvertedLeadCount { get; init; }
    public int NewLeadCount { get; init; }
    public List<SummaryGroupResult> LeadsByStatus { get; init; } = new();
    public List<SummaryGroupResult> LeadsBySource { get; init; } = new();
    public int AccountCount { get; init; }
    public int ContactCount { get; init; }
    public int AccountsWithDeals { get; init; }
    public int RepeatAccounts { get; init; }
    public int ActiveAccounts90d { get; init; }
    public int ActivityCount { get; init; }
    public int CompletedActivityCount { get; init; }
    public List<string> Countries { get; init; } = new();
    public decimal LostAmount { get; init; }
    public List<SummaryGroupResult> TopWonAccounts { get; init; } = new();
    public List<SummaryGroupResult> OpportunitiesBySource { get; init; } = new();
    public List<SummaryPriceBookResult> PriceBooks { get; init; } = new();
    public List<SummaryGroupResult> RevenueByFamily { get; init; } = new();
    public List<SummaryProductResult> TopProducts { get; init; } = new();
    public SummaryDiscountResult Discount { get; init; } = new(0, 0, 0, null);
    public int ActiveProductCount { get; init; }
    public int ActivePriceBookCount { get; init; }
}

/// <summary>
/// The totals the dashboard, home and analytics pages show, counted in the database instead of from a thousand rows
/// of each list read into the browser. Each figure is taken over the records the user's lists show (the user's own,
/// their department's when they manage one, their reports'), with the dashboard's own rules: a stage named
/// "Closed Won" / "Closed Lost" closes an opportunity, its date is its close date (else its creation), a lead's its
/// creation, an activity's its start.
/// </summary>
public class GetSummaryHandler : IQueryHandler<GetSummary, SummaryResult>
{
    private const string ClosedWon = "Closed Won";
    private const string ClosedLost = "Closed Lost";
    private const int TrendMonths = 6;
    private const int TopDealCount = 6;
    private const int TopAccountCount = 5;
    private const int TopProductCount = 10;

    private readonly ApplicationDbContext _context;
    private readonly CRM.Shared.IRecordVisibility _visibility;

    public GetSummaryHandler(ApplicationDbContext context, CRM.Shared.IRecordVisibility visibility)
    {
        _context = context;
        _visibility = visibility;
    }

    public async System.Threading.Tasks.Task<SummaryResult> Handle(GetSummary request, CancellationToken ct)
    {
        // The same records the user's lists show (CRM.Shared.RecordVisibility).
        var visible = await _visibility.GetAsync(ct);
        var userId = visible.UserId;
        var now = DateTime.UtcNow;
        var from = request.DateFrom;
        var to = request.DateTo;

        var accountsInSector = _context.Set<CRM.Models.Account>().Where(a => a.SectorId == request.SectorId).Select(a => a.Id);

        // ── Opportunities ───────────────────────────────────────────────
        var oppsAnyDate = CRM.Shared.RecordVisibilityExtensions.VisibleTo(
            _context.Set<CRM.Models.Opportunity>().AsNoTracking(), visible, o => o.OwnerId);
        if (request.SectorId.HasValue) oppsAnyDate = oppsAnyDate.Where(o => o.AccountId != null && accountsInSector.Contains(o.AccountId.Value));
        if (request.OpportunityStageId.HasValue) oppsAnyDate = oppsAnyDate.Where(o => o.OpportunityStageId == request.OpportunityStageId);
        if (!string.IsNullOrWhiteSpace(request.OwnerId)) oppsAnyDate = oppsAnyDate.Where(o => o.AssignTo == request.OwnerId);
        var opps = oppsAnyDate;
        if (from.HasValue) opps = opps.Where(o => (o.ClosedDate ?? o.ExpectedCloseDate ?? o.CreatedAt) >= from);
        if (to.HasValue) opps = opps.Where(o => (o.ClosedDate ?? o.ExpectedCloseDate ?? o.CreatedAt) <= to);

        var won = opps.Where(o => o.OpportunityStage != null && o.OpportunityStage.Description == ClosedWon);
        var lost = opps.Where(o => o.OpportunityStage != null && o.OpportunityStage.Description == ClosedLost);
        var open = opps.Where(o => o.OpportunityStage == null || (o.OpportunityStage.Description != ClosedWon && o.OpportunityStage.Description != ClosedLost));

        var byStage = await opps
            .Where(o => o.OpportunityStage == null || o.OpportunityStage.Description != ClosedLost)
            .GroupBy(o => new { o.OpportunityStageId, Name = o.OpportunityStage != null ? o.OpportunityStage.Description : null })
            .Select(g => new { g.Key.OpportunityStageId, g.Key.Name, Count = g.Count(), Amount = g.Sum(o => o.Amount ?? 0) })
            .ToListAsync(ct);

        var trendStart = new DateTime(now.Year, now.Month, 1, 0, 0, 0, DateTimeKind.Utc).AddMonths(-(TrendMonths - 1));
        var wonByMonth = await oppsAnyDate
            .Where(o => o.OpportunityStage != null && o.OpportunityStage.Description == ClosedWon)
            .Where(o => (o.ClosedDate ?? o.ExpectedCloseDate) >= trendStart)
            .GroupBy(o => new { (o.ClosedDate ?? o.ExpectedCloseDate)!.Value.Year, (o.ClosedDate ?? o.ExpectedCloseDate)!.Value.Month })
            .Select(g => new { g.Key.Year, g.Key.Month, Amount = g.Sum(o => o.Amount ?? 0) })
            .ToListAsync(ct);
        var openedByMonth = await oppsAnyDate
            .Where(o => o.CreatedAt >= trendStart)
            .GroupBy(o => new { o.CreatedAt.Year, o.CreatedAt.Month })
            .Select(g => new { g.Key.Year, g.Key.Month, Amount = g.Sum(o => o.Amount ?? 0) })
            .ToListAsync(ct);

        var topDeals = await open
            .OrderByDescending(o => o.Amount)
            .Take(TopDealCount)
            .Select(o => new SummaryDealResult(o.Id, o.Description, o.AccountId,
                _context.Set<CRM.Models.Account>().Where(a => a.Id == o.AccountId).Select(a => a.Name ?? a.Description).FirstOrDefault(),
                o.OpportunityStage != null ? o.OpportunityStage.Description : null, o.Amount ?? 0, o.ClosedDate ?? o.ExpectedCloseDate))
            .ToListAsync(ct);

        var cycle = await won
            .Where(o => (o.ClosedDate ?? o.ExpectedCloseDate) != null)
            .Select(o => (double?)SqlServerDbFunctionsExtensions.DateDiffDay(EF.Functions, o.CreatedAt, (o.ClosedDate ?? o.ExpectedCloseDate)!.Value))
            .AverageAsync(ct);

        // ── Leads ───────────────────────────────────────────────────────
        var leads = CRM.Shared.RecordVisibilityExtensions.VisibleTo(
            _context.Set<CRM.Models.Lead>().AsNoTracking(), visible, l => l.OwnerId);
        if (!string.IsNullOrWhiteSpace(request.OwnerId)) leads = leads.Where(l => l.AssignTo == request.OwnerId);
        var countries = await leads.Where(l => l.Country != null && l.Country != "").Select(l => l.Country!).Distinct().OrderBy(c => c).ToListAsync(ct);
        if (request.LeadStateId.HasValue) leads = leads.Where(l => l.LeadStateId == request.LeadStateId);
        if (!string.IsNullOrWhiteSpace(request.Country)) leads = leads.Where(l => l.Country == request.Country);
        if (from.HasValue) leads = leads.Where(l => l.CreatedAt >= from);
        if (to.HasValue) leads = leads.Where(l => l.CreatedAt <= to);

        var leadsByStatus = await leads
            .GroupBy(l => new { l.LeadStateId, Name = l.LeadState != null ? l.LeadState.Description : null })
            .Select(g => new SummaryGroupResult(g.Key.LeadStateId.ToString(), g.Key.Name ?? "No status", g.Count(), 0, 0))
            .ToListAsync(ct);
        var leadsBySource = await leads
            .GroupBy(l => new { l.LeadSourceId, Name = l.LeadSource != null ? l.LeadSource.Description : null })
            .Select(g => new SummaryGroupResult(g.Key.LeadSourceId.ToString(), g.Key.Name ?? "Unspecified", g.Count(), 0, g.Count(l => l.IsConverted)))
            .ToListAsync(ct);

        // ── Analytics: won accounts, sources, price books, line items ──────
        var topWon = await won.Where(o => o.AccountId != null)
            .GroupBy(o => o.AccountId)
            .Select(g => new { AccountId = g.Key, Count = g.Count(), Amount = g.Sum(o => o.Amount ?? 0) })
            .OrderByDescending(x => x.Amount)
            .Take(TopAccountCount)
            .ToListAsync(ct);
        var topWonIds = topWon.Select(x => x.AccountId!.Value).ToList();
        var topWonNames = await _context.Set<CRM.Models.Account>().AsNoTracking().Where(a => topWonIds.Contains(a.Id))
            .Select(a => new { a.Id, Name = a.Name ?? a.Description }).ToDictionaryAsync(a => a.Id, a => a.Name, ct);

        // An opportunity's lead source is free text: a source's name, or (from some forms) its id.
        var oppsBySource = await opps.GroupBy(o => o.LeadSource)
            .Select(g => new { Source = g.Key, Count = g.Count(), Amount = g.Sum(o => o.Amount ?? 0) })
            .ToListAsync(ct);
        var sourceNames = await _context.Set<CRM.Models.LeadSource>().AsNoTracking()
            .Select(s => new { s.Id, s.Description }).ToDictionaryAsync(s => s.Id, s => s.Description, ct);
        string SourceLabel(string? source) => string.IsNullOrWhiteSpace(source) ? "Unspecified"
            : Guid.TryParse(source, out var sourceId) ? (sourceNames.GetValueOrDefault(sourceId) ?? "Unspecified") : source.Trim();

        var byBook = await opps.Where(o => o.PriceBookId != null)
            .GroupBy(o => o.PriceBookId)
            .Select(g => new { Id = g.Key, Count = g.Count(), Amount = g.Sum(o => o.Amount ?? 0) })
            .ToListAsync(ct);
        var bookIds = byBook.Select(b => b.Id!.Value).ToList();
        var books = await _context.Set<CRM.Models.PriceBook>().AsNoTracking().Where(b => bookIds.Contains(b.Id))
            .Select(b => new { b.Id, b.Name, b.IsStandard }).ToDictionaryAsync(b => b.Id, ct);

        var oppIds = opps.Select(o => o.Id);
        var lines = _context.Set<CRM.Models.OpportunityProduct>().AsNoTracking().Where(l => oppIds.Contains(l.OpportunityId));
        var byFamily = await lines
            .GroupBy(l => l.PricebookEntry!.Product!.ProductFamily)
            .Select(g => new { Family = g.Key, Amount = g.Sum(l => l.TotalPrice) })
            .ToListAsync(ct);
        var topProducts = await lines
            .GroupBy(l => new { l.PricebookEntry!.ProductId, l.PricebookEntry.Product!.Name, l.PricebookEntry.Product.ProductFamily })
            .Select(g => new { g.Key.ProductId, g.Key.Name, g.Key.ProductFamily, Quantity = g.Sum(l => l.Quantity), Revenue = g.Sum(l => l.TotalPrice) })
            .OrderByDescending(p => p.Quantity)
            .Take(TopProductCount)
            .ToListAsync(ct);
        // What each line sold for against the list price of the price book entry it came from.
        var discount = await lines
            .Where(l => l.PricebookEntry != null && l.PricebookEntry.ListPrice > 0)
            .GroupBy(_ => 1)
            .Select(g => new
            {
                Compared = g.Count(),
                Discounted = g.Count(l => l.UnitPrice < l.PricebookEntry!.ListPrice),
                Premium = g.Count(l => l.UnitPrice > l.PricebookEntry!.ListPrice),
                Deviation = g.Sum(l => (l.UnitPrice - l.PricebookEntry!.ListPrice) / l.PricebookEntry.ListPrice * 100),
            })
            .FirstOrDefaultAsync(ct);

        // ── Accounts, contacts, activities ──────────────────────────────
        var accounts = CRM.Shared.RecordVisibilityExtensions.VisibleTo(
            _context.Set<CRM.Models.Account>().AsNoTracking(), visible, a => a.OwnerId, a => a.ErpId != null);
        if (request.SectorId.HasValue) accounts = accounts.Where(a => a.SectorId == request.SectorId);
        var accountIds = accounts.Select(a => a.Id);

        var dealsPerAccount = opps.Where(o => o.AccountId != null && accountIds.Contains(o.AccountId.Value))
            .GroupBy(o => o.AccountId).Select(g => g.Count());

        var contacts = CRM.Shared.RecordVisibilityExtensions.VisibleTo(
            _context.Set<CRM.Models.Contact>().AsNoTracking(), visible, c => c.OwnerId, c => c.ErpId != null);
        if (request.SectorId.HasValue) contacts = contacts.Where(c => c.AccountId != null && accountIds.Contains(c.AccountId.Value));

        // The user's own activities only (as before); none without a user.
        var myActivities = _context.Set<CRM.Models.Activity>().AsNoTracking().Where(a => userId != null && a.CreatedBy == userId);
        var since = now.AddDays(-90);
        var activeAccounts = await accounts
            .CountAsync(a => myActivities.Any(x => x.AccountId == a.Id && x.StartDateTime >= since), ct);
        var activities = myActivities;
        if (request.SectorId.HasValue) activities = activities.Where(a => a.AccountId != null && accountIds.Contains(a.AccountId.Value));
        if (from.HasValue) activities = activities.Where(a => a.StartDateTime >= from);
        if (to.HasValue) activities = activities.Where(a => a.StartDateTime <= to);

        return new SummaryResult
        {
            OpportunityCount = await opps.CountAsync(ct),
            OpenCount = await open.CountAsync(ct),
            OpenAmount = await open.SumAsync(o => o.Amount ?? 0, ct),
            WonCount = await won.CountAsync(ct),
            WonAmount = await won.SumAsync(o => o.Amount ?? 0, ct),
            LostCount = await lost.CountAsync(ct),
            PastCloseDateCount = await open.CountAsync(o => (o.ClosedDate ?? o.ExpectedCloseDate) < now, ct),
            AverageSalesCycleDays = cycle,
            PipelineByStage = byStage.Select(s => new SummaryGroupResult(s.OpportunityStageId?.ToString(), s.Name ?? "No stage", s.Count, s.Amount)).ToList(),
            RevenueTrend = Enumerable.Range(0, TrendMonths).Select(i => trendStart.AddMonths(i)).Select(m => new SummaryMonthResult(m.Year, m.Month,
                wonByMonth.Where(x => x.Year == m.Year && x.Month == m.Month).Sum(x => x.Amount),
                openedByMonth.Where(x => x.Year == m.Year && x.Month == m.Month).Sum(x => x.Amount))).ToList(),
            TopDeals = topDeals,
            LeadCount = await leads.CountAsync(ct),
            ConvertedLeadCount = await leads.CountAsync(l => l.IsConverted, ct),
            NewLeadCount = await leads.CountAsync(l => l.LeadState != null && l.LeadState.Description == "New", ct),
            LeadsByStatus = leadsByStatus,
            LeadsBySource = leadsBySource,
            AccountCount = await accounts.CountAsync(ct),
            ContactCount = await contacts.CountAsync(ct),
            AccountsWithDeals = await dealsPerAccount.CountAsync(ct),
            RepeatAccounts = await dealsPerAccount.CountAsync(n => n > 1, ct),
            ActiveAccounts90d = activeAccounts,
            ActivityCount = await activities.CountAsync(ct),
            CompletedActivityCount = await activities.CountAsync(a => a.ActivityState != null && a.ActivityState.Description != null
                && (a.ActivityState.Description.Contains("Complet") || a.ActivityState.Description.Contains("Closed") || a.ActivityState.Description.Contains("Done")), ct),
            Countries = countries,
            LostAmount = await lost.SumAsync(o => o.Amount ?? 0, ct),
            TopWonAccounts = topWon.Select(x => new SummaryGroupResult(x.AccountId.ToString(),
                topWonNames.GetValueOrDefault(x.AccountId!.Value) ?? "Unknown account", x.Count, x.Amount)).ToList(),
            OpportunitiesBySource = oppsBySource
                .GroupBy(x => SourceLabel(x.Source))
                .Select(g => new SummaryGroupResult(g.Key, g.Key, g.Sum(x => x.Count), g.Sum(x => x.Amount)))
                .OrderByDescending(g => g.Amount).ToList(),
            PriceBooks = byBook.Select(b => new SummaryPriceBookResult(b.Id!.Value,
                    books.TryGetValue(b.Id!.Value, out var book) ? book.Name : "Unknown price book", book?.IsStandard ?? false, b.Count, b.Amount))
                .OrderByDescending(b => b.Revenue).ToList(),
            RevenueByFamily = byFamily
                .GroupBy(f => string.IsNullOrWhiteSpace(f.Family) ? "Unspecified" : f.Family!)
                .Select(g => new SummaryGroupResult(g.Key, g.Key, 0, g.Sum(f => f.Amount)))
                .OrderByDescending(g => g.Amount).ToList(),
            TopProducts = topProducts.Select(p => new SummaryProductResult(p.ProductId, p.Name,
                string.IsNullOrWhiteSpace(p.ProductFamily) ? "Unspecified" : p.ProductFamily, p.Quantity, p.Revenue)).ToList(),
            Discount = discount is null || discount.Compared == 0
                ? new SummaryDiscountResult(0, 0, 0, null)
                : new SummaryDiscountResult(discount.Compared, discount.Discounted, discount.Premium, (double)(discount.Deviation / discount.Compared)),
            ActiveProductCount = await _context.Set<CRM.Models.Product>().CountAsync(p => p.IsActive, ct),
            ActivePriceBookCount = await _context.Set<CRM.Models.PriceBook>().CountAsync(b => b.IsActive, ct),
        };
    }
}
