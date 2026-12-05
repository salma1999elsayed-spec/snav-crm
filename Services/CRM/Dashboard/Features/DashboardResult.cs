
using CRM.CRMConfig;
using System;
using System.Collections.Generic;

namespace CRM.Dashboard.Features
{
    public record DashboardResult
    {
        public DashboardSummary Summary { get; set; } = new();
        public List<DashboardLeadDto> RecentLeads { get; set; } = new();
        public List<DashboardOpportunityDto> RecentOpportunities { get; set; } = new();
        public List<DashboardContactDto> RecentContacts { get; set; } = new();
        public List<DashboardRecentRecordDto> RecentRecords { get; set; } = new();

        public List<DashboardMetric> Metrics { get; set; } = new();
        public List<DashboardChart> Charts { get; set; } = new();
    }

    public class DashboardSummary
    {
        public int TotalLeads { get; set; }
        public int NewLeads { get; set; }
        public int TotalContacts { get; set; }
        public int TotalAccounts { get; set; }
        public int TotalOpportunities { get; set; }
        public decimal TotalRevenue { get; set; }
    }

    public class DashboardLeadDto
    {
        public string Id { get; set; } = string.Empty;
        public string FirstName { get; set; } = string.Empty;
        public string LastName { get; set; } = string.Empty;
        public string Company { get; set; } = string.Empty;
        public string Status { get; set; } = string.Empty;
        public string Phone { get; set; } = string.Empty;
        public string Email { get; set; } = string.Empty;
        public string Owner { get; set; } = string.Empty;
        public DateTime? CreatedAt { get; set; }
    }

    public class DashboardOpportunityDto
    {
        public string Id { get; set; } = string.Empty;
        public string Name { get; set; } = string.Empty;
        public string AccountName { get; set; } = string.Empty;
        public string? AccountId { get; set; }
        public string Stage { get; set; } = string.Empty;
        public decimal? Amount { get; set; }
        public DateTime? CloseDate { get; set; }
        public DateTime? CreatedAt { get; set; }
    }

    public class DashboardContactDto
    {
        public string Id { get; set; } = string.Empty;
        public string FirstName { get; set; } = string.Empty;
        public string LastName { get; set; } = string.Empty;
        public string FullName { get; set; } = string.Empty;
        public string AccountName { get; set; } = string.Empty;
        public string? AccountId { get; set; }
        public string Phone { get; set; } = string.Empty;
        public string Email { get; set; } = string.Empty;
        public DateTime? CreatedAt { get; set; }
    }

    public class DashboardRecentRecordDto
    {
        public string Id { get; set; } = string.Empty;
        public string Name { get; set; } = string.Empty;
        public string Type { get; set; } = string.Empty; // Lead, Contact, Opportunity, Account
        public string Icon { get; set; } = string.Empty;
        public string Color { get; set; } = string.Empty;
        public DateTime? CreatedAt { get; set; }
    }

    public class DashboardMetric
    {
        public string Name { get; set; } = string.Empty;
        public int Value { get; set; }
    }

    public class DashboardChart
    {
        public string Name { get; set; } = string.Empty;
        private int _totalCount;
        public int TotalCount
        {
            get => _totalCount;
            private set => _totalCount = value;
        }

        private List<ChartData> _data = new();
        public List<ChartData> Data
        {
            get => _data;
            set
            {
                _data = value ?? new List<ChartData>();
                TotalCount = _data.Sum(d => d.Value);
            }
        }
    }

    public class ChartData
    {
        public string Label { get; set; } = string.Empty;
        public int Value { get; set; }
    }
}



