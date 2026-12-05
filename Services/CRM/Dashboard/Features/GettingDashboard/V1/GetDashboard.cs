

using Ardalis.GuardClauses;
using BuildingBlocks.Core.CQRS;
using FluentValidation;
using Microsoft.EntityFrameworkCore;
using CRM.Data;
using CRM.Models;
using BuildingBlocks.Web;
using System.Linq.Expressions;
using System.Linq;

namespace CRM.Dashboard.Features.GettingDashboard.V1
{
    public record GetTheDashboard(DateTime StartDate = default, DateTime EndDate = default, int RecentLimit = 5) : IQuery<DashboardResult>;

    public record GetTheDashboardResult : DashboardResult;

    public class GetTheDashboardValidator : AbstractValidator<GetTheDashboard>
    {
        public GetTheDashboardValidator()
        {
            // Check if the End Date is not before the Start Date
            RuleFor(x => x.EndDate)
                 .Must((x, endDate) =>
                     (endDate != default && x.StartDate != default)
                     ? endDate >= x.StartDate
                     : true)
                 .WithMessage("End Date must be greater than or equal to Start Date when both dates are provided.");
        }
    }

    public class GetTheDashboardHandler : IQueryHandler<GetTheDashboard, DashboardResult>
    {
        private readonly IMapper _mapper;
        private readonly ApplicationDbContext _context;
        private readonly ILogger<GetTheDashboardHandler> _logger;
        private readonly CRM.Shared.IRecordVisibility _visibility;

        public GetTheDashboardHandler(IMapper mapper, ApplicationDbContext context, ILogger<GetTheDashboardHandler> logger, CRM.Shared.IRecordVisibility visibility)
        {
            _mapper = mapper;
            _context = context;
            _logger = logger;
            _visibility = visibility;
        }

        public async Task<DashboardResult> Handle(GetTheDashboard request, CancellationToken cancellationToken)
        {
            _logger.LogInformation("QueryHandler {Query}, Request {Request}", nameof(GetTheDashboard), request);

            try
            {
                var result = new DashboardResult();
                _logger.LogInformation("Getting Needed Variables");
                #region Needed Variable
                // Whose records the user sees (CRM.Shared.RecordVisibility): the metrics below split them into the
                // user's own, their reports' and their department's; the summary and recent lists show all of them.
                var visible = await _visibility.GetAsync(cancellationToken);
                var userId = visible.UserId ?? string.Empty;
                var limit = request.RecentLimit <= 0 ? 5 : request.RecentLimit;
                var userIdsUnderDepartment = visible.DepartmentMembers.Select(id => (string?)id).ToList();
                var userIdsUnderManager = visible.Reports.Select(id => (string?)id).ToList();
                #endregion

                #region Summary
                _logger.LogInformation("Getting Dashboard Summary");
                var leadsQuery = CRM.Shared.RecordVisibilityExtensions.VisibleTo(_context.Set<Lead>(), visible, l => l.OwnerId);
                var contactsQuery = CRM.Shared.RecordVisibilityExtensions.VisibleTo(_context.Set<CRM.Models.Contact>(), visible, c => c.OwnerId, c => c.ErpId != null);
                var accountsQuery = CRM.Shared.RecordVisibilityExtensions.VisibleTo(_context.Set<CRM.Models.Account>(), visible, a => a.OwnerId, a => a.ErpId != null);
                var oppsQuery = CRM.Shared.RecordVisibilityExtensions.VisibleTo(_context.Set<CRM.Models.Opportunity>(), visible, o => o.OwnerId);

                if (request.StartDate != default)
                {
                    leadsQuery = leadsQuery.Where(l => l.CreatedAt >= request.StartDate);
                    contactsQuery = contactsQuery.Where(c => c.CreatedAt >= request.StartDate);
                    accountsQuery = accountsQuery.Where(a => a.CreatedAt >= request.StartDate);
                    oppsQuery = oppsQuery.Where(o => o.CreatedAt >= request.StartDate);
                }

                if (request.EndDate != default)
                {
                    leadsQuery = leadsQuery.Where(l => l.CreatedAt <= request.EndDate);
                    contactsQuery = contactsQuery.Where(c => c.CreatedAt <= request.EndDate);
                    accountsQuery = accountsQuery.Where(a => a.CreatedAt <= request.EndDate);
                    oppsQuery = oppsQuery.Where(o => o.CreatedAt <= request.EndDate);
                }

                var totalLeads = await leadsQuery.CountAsync(cancellationToken);
                var newLeads = await leadsQuery.CountAsync(l => l.LeadState != null && l.LeadState.Description == "New", cancellationToken);
                var totalContacts = await contactsQuery.CountAsync(cancellationToken);
                var totalAccounts = await accountsQuery.CountAsync(cancellationToken);
                var totalOpps = await oppsQuery.CountAsync(cancellationToken);
                var totalRevenueDouble = await oppsQuery
                    .SelectMany(o => o.OpportunityProducts)
                    .SumAsync(p => p.TotalPrice, cancellationToken);
                var totalRevenue = (decimal)totalRevenueDouble;

                result.Summary = new DashboardSummary
                {
                    TotalLeads = totalLeads,
                    NewLeads = newLeads,
                    TotalContacts = totalContacts,
                    TotalAccounts = totalAccounts,
                    TotalOpportunities = totalOpps,
                    TotalRevenue = totalRevenue
                };
                #endregion

                #region Recent Records Lists
                _logger.LogInformation("Getting Recent Records");
                var recentLeadsList = await leadsQuery
                    .Include(l => l.LeadState)
                    .OrderByDescending(l => l.CreatedAt)
                    .Take(limit)
                    .Select(l => new DashboardLeadDto
                    {
                        Id = l.Id.ToString(),
                        FirstName = l.FirstName,
                        LastName = l.LastName,
                        Company = l.Company,
                        Status = l.LeadState != null ? l.LeadState.Description : string.Empty,
                        Phone = l.Phone ?? string.Empty,
                        Email = l.Email ?? string.Empty,
                        Owner = l.AssignTo ?? string.Empty,
                        CreatedAt = l.CreatedAt
                    })
                    .ToListAsync(cancellationToken);
                result.RecentLeads = recentLeadsList;

                var recentOppsList = await oppsQuery
                    .Include(o => o.Account)
                    .Include(o => o.OpportunityStage)
                    .Include(o => o.OpportunityProducts)
                    .OrderByDescending(o => o.CreatedAt)
                    .Take(limit)
                    .Select(o => new DashboardOpportunityDto
                    {
                        Id = o.Id.ToString(),
                        Name = o.Description ?? o.ArabicDescription ?? "Opportunity " + o.Code,
                        AccountName = o.Account != null ? (o.Account.Description ?? o.Account.ArabicDescription ?? string.Empty) : string.Empty,
                        AccountId = o.AccountId.HasValue ? o.AccountId.Value.ToString() : null,
                        Stage = o.OpportunityStage != null ? o.OpportunityStage.Description : string.Empty,
                        Amount = (decimal?)(o.OpportunityProducts.Sum(p => p.TotalPrice)),
                        CloseDate = o.ExpectedCloseDate,
                        CreatedAt = o.CreatedAt
                    })
                    .ToListAsync(cancellationToken);
                result.RecentOpportunities = recentOppsList;

                var recentContactsList = await contactsQuery
                    .Include(c => c.Account)
                    .OrderByDescending(c => c.CreatedAt)
                    .Take(limit)
                    .Select(c => new DashboardContactDto
                    {
                        Id = c.Id.ToString(),
                        FirstName = string.Empty,
                        LastName = c.FullName ?? string.Empty,
                        FullName = c.FullName ?? string.Empty,
                        AccountName = c.Account != null ? (c.Account.Description ?? c.Account.ArabicDescription ?? string.Empty) : string.Empty,
                        AccountId = c.AccountId.HasValue ? c.AccountId.Value.ToString() : null,
                        Phone = c.Phone ?? c.Mobile ?? string.Empty,
                        Email = c.Email ?? string.Empty,
                        CreatedAt = c.CreatedAt
                    })
                    .ToListAsync(cancellationToken);
                result.RecentContacts = recentContactsList;

                var feed = new List<DashboardRecentRecordDto>();
                foreach (var l in recentLeadsList.Take(3))
                {
                    feed.Add(new DashboardRecentRecordDto
                    {
                        Id = l.Id,
                        Name = (l.FirstName + " " + l.LastName).Trim(),
                        Type = "Lead",
                        Icon = "pi pi-users",
                        Color = "#0176d3",
                        CreatedAt = l.CreatedAt
                    });
                }

                foreach (var c in recentContactsList.Take(3))
                {
                    feed.Add(new DashboardRecentRecordDto
                    {
                        Id = c.Id,
                        Name = string.IsNullOrWhiteSpace(c.FullName) ? (c.FirstName + " " + c.LastName).Trim() : c.FullName,
                        Type = "Contact",
                        Icon = "pi pi-user",
                        Color = "#16a34a",
                        CreatedAt = c.CreatedAt
                    });
                }

                foreach (var o in recentOppsList.Take(3))
                {
                    feed.Add(new DashboardRecentRecordDto
                    {
                        Id = o.Id,
                        Name = o.Name,
                        Type = "Opportunity",
                        Icon = "pi pi-star",
                        Color = "#f97316",
                        CreatedAt = o.CreatedAt
                    });
                }

                result.RecentRecords = feed.OrderByDescending(r => r.CreatedAt).ToList();
                #endregion

                _logger.LogInformation("Getting The Metrics");
                #region Get The Metrics
                var metrics = new List<DashboardMetric>();
                metrics.AddRange(await GetLeadMetrics(userId, userIdsUnderManager, userIdsUnderDepartment, request.StartDate, request.EndDate, cancellationToken));
                metrics.AddRange(await GetOpportunityMetrics(userId, userIdsUnderManager, userIdsUnderDepartment, request.StartDate, request.EndDate, cancellationToken));
                metrics.AddRange(await GetConvertedOpportunityMetrics(userId, userIdsUnderManager, userIdsUnderDepartment, request.StartDate, request.EndDate, cancellationToken));
                result.Metrics = metrics;
                #endregion

                #region Get The Charts
                _logger.LogInformation("Getting Lead Chart 1");
                result.Charts.Add(await GetLeadChart("Leads", userId, null, request.StartDate, request.EndDate, cancellationToken));

                _logger.LogInformation("Getting Lead Chart 2");
                if (userIdsUnderManager.Count > 0)
                {
                    result.Charts.Add(await GetLeadChart("Manager Leads", null, userIdsUnderManager, request.StartDate, request.EndDate, cancellationToken));
                }
                _logger.LogInformation("Getting Lead Chart 3");
                if (userIdsUnderDepartment.Count > 0)
                {
                    result.Charts.Add(await GetLeadChart("Department Leads", null, userIdsUnderDepartment, request.StartDate, request.EndDate, cancellationToken));
                }

                _logger.LogInformation("Getting Opportunities Chart 1");
                result.Charts.Add(await GetOpportunityChart("Opportunities", userId, null, request.StartDate, request.EndDate, cancellationToken));

                _logger.LogInformation("Getting Opportunities Chart 2");
                if (userIdsUnderManager.Count > 0)
                {
                    result.Charts.Add(await GetOpportunityChart("Manager Opportunities", null, userIdsUnderManager, request.StartDate, request.EndDate, cancellationToken));
                }

                _logger.LogInformation("Getting Opportunities Chart 3");
                if (userIdsUnderDepartment != null)
                {
                    result.Charts.Add(await GetOpportunityChart("Department Opportunities", null, userIdsUnderDepartment, request.StartDate, request.EndDate, cancellationToken));
                }
                #endregion

                return result;
            }
            catch (Exception ex)
            {
                _logger.LogError(ex, "An error occurred while processing GetTheDashboard request");
                throw new Exceptions.DashboardAlreadyExistsException("Dashboard Getting Failed.", ex);
            }
        }


        #region Helper Method For Matrix
        // Helper method to get lead metrics
        private async Task<List<DashboardMetric>> GetLeadMetrics(
      string userId,
      List<string?> userIdsUnderManager,
      List<string?> userIdsUnderDepartment,
      DateTime startTime,
      DateTime endTime,
      CancellationToken cancellationToken)
        {
            var metrics = new List<DashboardMetric>();

            // Base query for leads
            var query = _context.Set<Lead>().AsQueryable();

            // Apply date range filter if startTime and endTime are not default
            if (startTime != default)
            {
                query = query.Where(l => l.CreatedAt >= startTime);
            }

            if (endTime != default)
            {
                query = query.Where(l => l.CreatedAt <= endTime);
            }

            // Get the user's lead count
            var userLeadCount = await query
                .CountAsync(l => l.OwnerId == userId, cancellationToken);
            metrics.Add(new DashboardMetric { Name = "Your Leads", Value = userLeadCount });

            // Get the lead count for users under the manager
            if (userIdsUnderManager.Count > 0)
            {
                var underManagerLeadCount = await query
                    .CountAsync(l => userIdsUnderManager.Contains(l.OwnerId), cancellationToken);
                metrics.Add(new DashboardMetric { Name = "Under Manager Leads", Value = underManagerLeadCount });
            }

            // Get the lead count for users under the department
            if (userIdsUnderDepartment.Count > 0)
            {
                var departmentLeadCount = await query
                    .CountAsync(l => userIdsUnderDepartment.Contains(l.OwnerId), cancellationToken);
                metrics.Add(new DashboardMetric { Name = "Department Leads", Value = departmentLeadCount });
            }

            return metrics;
        }
        // Helper method to get opportunity metrics
        private async Task<List<DashboardMetric>> GetOpportunityMetrics(
            string userId,
            List<string?> userIdsUnderManager,
            List<string?> userIdsUnderDepartment,
            DateTime startTime,
            DateTime endTime,
            CancellationToken cancellationToken)
        {
            var metrics = new List<DashboardMetric>();

            // Base query for leads
            var query = _context.Set<CRM.Models.Opportunity>().AsQueryable();

            // Apply date range filter if startTime and endTime are not default
            if (startTime != default)
            {
                query = query.Where(l => l.CreatedAt >= startTime);
            }

            if (endTime != default)
            {
                query = query.Where(l => l.CreatedAt <= endTime);
            }

            // Get the user's opportunity count
            var userOpportunityCount = await query
                .CountAsync(l => l.OwnerId == userId, cancellationToken);
            metrics.Add(new DashboardMetric { Name = "Your Opportunities", Value = userOpportunityCount });

            // Get the opportunity count for users under the manager
            if (userIdsUnderManager.Count > 0)
            {
                var underManagerOpportunityCount = await query
                    .CountAsync(l => userIdsUnderManager.Contains(l.OwnerId), cancellationToken);
                metrics.Add(new DashboardMetric { Name = "Under Manager Opportunities", Value = underManagerOpportunityCount });
            }

            // Get the opportunity count for users under the department
            if (userIdsUnderDepartment.Count > 0)
            {
                var departmentOpportunityCount = await query
                    .CountAsync(l => userIdsUnderDepartment.Contains(l.OwnerId), cancellationToken);
                metrics.Add(new DashboardMetric { Name = "Department Opportunities", Value = departmentOpportunityCount });
            }

            return metrics;
        }

        // Helper method to get converted opportunity metrics
        private async Task<List<DashboardMetric>> GetConvertedOpportunityMetrics(
            string userId,
            List<string?> userIdsUnderManager,
            List<string?> userIdsUnderDepartment,
            DateTime startTime,
            DateTime endTime,
            CancellationToken cancellationToken)
        {
            var metrics = new List<DashboardMetric>();

            // Base query for leads
            var query = _context.Set<CRM.Models.Opportunity>().AsQueryable();

            // Apply date range filter if startTime and endTime are not default
            if (startTime != default)
            {
                query = query.Where(l => l.CreatedAt >= startTime);
            }

            if (endTime != default)
            {
                query = query.Where(l => l.CreatedAt <= endTime);
            }

            // Get the user's converted opportunity count
            var userConvertedOpportunityCount = await query
                .CountAsync(l => l.OwnerId == userId && l.IsConvertedFromLead, cancellationToken);
            metrics.Add(new DashboardMetric { Name = "Your Converted Opportunities", Value = userConvertedOpportunityCount });

            // Get the converted opportunity count for users under the manager
            if (userIdsUnderManager.Count > 0)
            {
                var underManagerConvertedOpportunityCount = await query
                    .CountAsync(l => userIdsUnderManager.Contains(l.OwnerId) && l.IsConvertedFromLead, cancellationToken);
                metrics.Add(new DashboardMetric { Name = "Under Manager Converted Opportunities", Value = underManagerConvertedOpportunityCount });
            }

            // Get the converted opportunity count for users under the department
            if (userIdsUnderDepartment.Count > 0)
            {
                var departmentConvertedOpportunityCount = await query
                    .CountAsync(l => userIdsUnderDepartment.Contains(l.OwnerId) && l.IsConvertedFromLead, cancellationToken);
                metrics.Add(new DashboardMetric { Name = "Department Converted Opportunities", Value = departmentConvertedOpportunityCount });
            }

            return metrics;
        }

        #endregion


        #region Helper Method For Charts
        // Generic method to get lead charts
        private async Task<DashboardChart> GetLeadChart(string chartName, string? userId, List<string?>? userIds, DateTime StartDate, DateTime EndDate, CancellationToken cancellationToken)
        {
            var query = _context.Set<Lead>().AsQueryable();

            if (userId != null)
            {
                query = query.Where(x => x.OwnerId == userId);
                if (StartDate != default)
                {
                    query = query.Where(x => x.CreatedAt >= StartDate);
                }

                if (EndDate != default)
                {
                    query = query.Where(x => x.CreatedAt <= EndDate);
                }
            }
            else if (userIds != null)
            {
                query = query.Where(x => userIds.Contains(x.OwnerId));
                if (StartDate != default)
                {
                    query = query.Where(x => x.CreatedAt >= StartDate);
                }

                if (EndDate != default)
                {
                    query = query.Where(x => x.CreatedAt <= EndDate);
                }
            }

            var chartData = await query
                .Include(x => x.LeadState)
                .GroupBy(lead => lead.LeadState != null ? lead.LeadState.Description : "New")
                .Select(group => new ChartData
                {
                    Label = group.Key,
                    Value = group.Count()
                })
                .ToListAsync(cancellationToken);

            return new DashboardChart
            {
                Name = chartName,
                Data = chartData
            };
        }
        // Generic method to get opportunity charts
        private async Task<DashboardChart> GetOpportunityChart(string chartName, string? userId, List<string?>? userIds, DateTime StartDate, DateTime EndDate, CancellationToken cancellationToken)
        {
            var query = _context.Set<CRM.Models.Opportunity>().AsQueryable();

            if (userId != null)
            {
                query = query.Where(x => x.OwnerId == userId);
                if (StartDate != default)
                {
                    query = query.Where(x => x.CreatedAt >= StartDate);
                }

                if (EndDate != default)
                {
                    query = query.Where(x => x.CreatedAt <= EndDate);
                }
            }
            else if (userIds != null)
            {
                query = query.Where(x => userIds.Contains(x.OwnerId));
                if (StartDate != default)
                {
                    query = query.Where(x => x.CreatedAt >= StartDate);
                }

                if (EndDate != default)
                {
                    query = query.Where(x => x.CreatedAt <= EndDate);
                }
            }

            var chartData = await query
                .Include(x => x.OpportunityState)
                .GroupBy(opportunity => opportunity.OpportunityState != null ? opportunity.OpportunityState.Name : "Open")
                .Select(group => new ChartData
                {
                    Label = group.Key,
                    Value = group.Count()
                })
                .ToListAsync(cancellationToken);

            return new DashboardChart
            {
                Name = chartName,
                Data = chartData
            };
        }
        #endregion
    }
}


