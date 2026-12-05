using ClosedXML.Excel;
using CRM.Models;
using Microsoft.EntityFrameworkCore;
using System.Text.RegularExpressions;

namespace CRM.Data
{
    public interface IExcelImportService
    {
        string? SanitizePhone(string? phone);
        string? SanitizeEmail(string? email);
        string? SanitizeString(string? value);
        (string FirstName, string LastName, string Company) ParseNames(string? rawContactName, string? rawCompanyName);
        Task<Guid?> ResolveLeadStatusAsync(string? mappedStatus, ApplicationDbContext db, CancellationToken cancellationToken = default);
        Task<List<Lead>> ProcessLeadExcelAsync(Stream fileStream, ApplicationDbContext db, string? tenantId = null, string? userId = null, CancellationToken cancellationToken = default);
    }

    public class ExcelImportService : IExcelImportService
    {
        private static readonly Regex PhoneCleanRegex = new(@"[^\d+]", RegexOptions.Compiled);
        private static readonly Regex EmailValidateRegex = new(@"^[^\s@]+@[^\s@]+\.[^\s@]+$", RegexOptions.Compiled | RegexOptions.IgnoreCase);

        public string? SanitizePhone(string? phone)
        {
            if (string.IsNullOrWhiteSpace(phone)) return null;

            var trimmed = phone.Trim();
            // Keep leading + if present, strip all other non-digit chars
            bool hasLeadingPlus = trimmed.StartsWith("+");
            var digitsOnly = PhoneCleanRegex.Replace(trimmed, "");

            if (digitsOnly.Length < 7) return null;

            return hasLeadingPlus ? "+" + digitsOnly : digitsOnly;
        }

        public string? SanitizeEmail(string? email)
        {
            if (string.IsNullOrWhiteSpace(email)) return null;

            var cleaned = email.Trim().Trim(',', ';', '.', '\'', '"').ToLowerInvariant();
            if (string.IsNullOrWhiteSpace(cleaned)) return null;

            return EmailValidateRegex.IsMatch(cleaned) ? cleaned : null;
        }

        public string? SanitizeString(string? value)
        {
            if (string.IsNullOrWhiteSpace(value)) return null;

            var trimmed = value.Trim().Trim('\'', '"');
            return string.IsNullOrWhiteSpace(trimmed) ? null : trimmed;
        }

        public (string FirstName, string LastName, string Company) ParseNames(string? rawContactName, string? rawCompanyName)
        {
            var cleanContact = SanitizeString(rawContactName);
            var cleanCompany = SanitizeString(rawCompanyName);

            bool hasContact = !string.IsNullOrWhiteSpace(cleanContact) && !cleanContact.Equals("Unknown", StringComparison.OrdinalIgnoreCase);
            bool hasCompany = !string.IsNullOrWhiteSpace(cleanCompany) && !cleanCompany.Equals("Unknown Company", StringComparison.OrdinalIgnoreCase);

            string company = hasCompany ? cleanCompany! : (hasContact ? cleanContact! : "Unknown Company");

            string firstName;
            string lastName;

            if (hasContact)
            {
                var parts = cleanContact!.Split(new[] { ' ' }, 2, StringSplitOptions.RemoveEmptyEntries);
                firstName = parts[0];
                lastName = parts.Length > 1 ? parts[1] : parts[0];
            }
            else if (hasCompany)
            {
                // Fallback to Company name: split on first space cleanly
                var parts = cleanCompany!.Split(new[] { ' ' }, 2, StringSplitOptions.RemoveEmptyEntries);
                firstName = parts[0];
                lastName = parts.Length > 1 ? parts[1] : parts[0];
            }
            else
            {
                firstName = "Unknown";
                lastName = "Unknown";
            }

            return (firstName, lastName, company);
        }

        public async Task<Guid?> ResolveLeadStatusAsync(string? mappedStatus, ApplicationDbContext db, CancellationToken cancellationToken = default)
        {
            var cleanStatus = SanitizeString(mappedStatus);

            if (!string.IsNullOrWhiteSpace(cleanStatus))
            {
                var matched = await db.Set<CRM.Models.LeadState>()
                    .Where(s => s.Description != null && s.Description.ToLower() == cleanStatus.ToLower())
                    .Select(s => (Guid?)s.Id)
                    .FirstOrDefaultAsync(cancellationToken);

                if (matched.HasValue) return matched;
            }

            // Default to "New" or first available LeadState
            return await db.Set<CRM.Models.LeadState>()
                .Where(s => s.Description == "New")
                .Select(s => (Guid?)s.Id)
                .FirstOrDefaultAsync(cancellationToken)
                ?? await db.Set<CRM.Models.LeadState>()
                    .Select(s => (Guid?)s.Id)
                    .FirstOrDefaultAsync(cancellationToken);
        }

        public async Task<List<Lead>> ProcessLeadExcelAsync(Stream fileStream, ApplicationDbContext db, string? tenantId = null, string? userId = null, CancellationToken cancellationToken = default)
        {
            using var workbook = new XLWorkbook(fileStream);
            var worksheet = workbook.Worksheets.FirstOrDefault();
            if (worksheet == null) return new List<Lead>();

            var headerRow = worksheet.Row(1);
            var colMap = new Dictionary<string, int>(StringComparer.OrdinalIgnoreCase);
            foreach (var cell in headerRow.CellsUsed())
            {
                var header = cell.Value.ToString().Trim();
                if (!string.IsNullOrEmpty(header))
                {
                    colMap[header] = cell.Address.ColumnNumber;
                }
            }

            string? GetValue(IXLRangeRow row, params string[] possibleNames)
            {
                foreach (var name in possibleNames)
                {
                    var key = colMap.Keys.FirstOrDefault(k => k.Contains(name, StringComparison.OrdinalIgnoreCase));
                    if (key != null && colMap.TryGetValue(key, out var colIdx))
                    {
                        var val = row.Cell(colIdx).Value.ToString()?.Trim();
                        if (!string.IsNullOrWhiteSpace(val)) return val;
                    }
                }
                return null;
            }

            var defaultLeadSourceId = await db.Set<CRM.Models.LeadSource>().Select(x => (Guid?)x.Id).FirstOrDefaultAsync(cancellationToken);
            var defaultLeadStateId = await ResolveLeadStatusAsync(null, db, cancellationToken);
            var defaultLeadTypeId = await db.Set<CRM.Models.LeadType>().Select(x => (Guid?)x.Id).FirstOrDefaultAsync(cancellationToken);

            // Empty means "the current tenant": SaveChanges stamps it on every new lead.
            var activeTenantId = !string.IsNullOrEmpty(tenantId) ? tenantId : string.Empty;
            var activeUserId = !string.IsNullOrEmpty(userId) ? userId : null;

            int nextIndex = 1;
            var lastCode = await db.Leads
                .Where(l => l.Code != null && l.Code.StartsWith("LD-"))
                .OrderByDescending(l => l.Code)
                .Select(l => l.Code)
                .FirstOrDefaultAsync(cancellationToken);

            if (lastCode != null && int.TryParse(lastCode.Replace("LD-", ""), out int parsedCode))
            {
                nextIndex = parsedCode + 1;
            }

            var rows = worksheet.RangeUsed().RowsUsed().Skip(1);
            var result = new List<Lead>();

            foreach (var row in rows)
            {
                var rawCompany = GetValue(row, "Customer Name", "Company", "Organization", "Account", "Client");
                var rawContact = GetValue(row, "Contact Person", "Contact Name", "First Name", "Full Name", "Contact");

                var (firstName, lastName, company) = ParseNames(rawContact, rawCompany);

                var title = SanitizeString(GetValue(row, "Job Title", "Position", "Job"));
                var email = SanitizeEmail(GetValue(row, "Email", "E-mail", "Mail"));
                var phone = SanitizePhone(GetValue(row, "Phone", "Mobile", "Cell", "Telephone", "Contact No"));
                var website = SanitizeString(GetValue(row, "Website", "URL", "Web"));
                var street = SanitizeString(GetValue(row, "Address Line 1", "Address", "Street", "Location"));
                var city = SanitizeString(GetValue(row, "City / District", "City", "District", "Town"));
                var state = SanitizeString(GetValue(row, "State / Province", "State", "Province", "Region"));
                var country = SanitizeString(GetValue(row, "Country", "Nation")) ?? "Saudi Arabia";
                var zip = SanitizeString(GetValue(row, "Postal Code", "Zip", "Zipcode", "P.O.Box"));
                var industry = SanitizeString(GetValue(row, "Industry", "Sector"));

                int.TryParse(GetValue(row, "Employees", "Size"), out int employees);
                decimal.TryParse(GetValue(row, "Revenue", "Annual"), out decimal revenue);
                decimal.TryParse(GetValue(row, "Amount", "Deal Value"), out decimal amount);

                var leadStatusName = GetValue(row, "Lead Status", "Status", "State");
                var leadStateId = !string.IsNullOrEmpty(leadStatusName)
                    ? await ResolveLeadStatusAsync(leadStatusName, db, cancellationToken)
                    : defaultLeadStateId;

                var newLead = new Lead(
                    firstName: firstName,
                    lastName: lastName,
                    company: company,
                    salutation: null,
                    title: title,
                    website: website,
                    code: $"LD-{nextIndex:D5}",
                    description: "Imported from Excel",
                    arabicDescription: null,
                    amount: amount,
                    expectedCloseDate: DateTime.UtcNow.AddMonths(3),
                    note: null,
                    phone: phone,
                    email: email,
                    street: street,
                    city: city,
                    stateProvince: state,
                    country: country,
                    zipPostalCode: zip,
                    industry: industry,
                    numberOfEmployees: employees,
                    annualRevenue: revenue,
                    emailOptOut: false,
                    leadSourceId: defaultLeadSourceId,
                    leadStateId: leadStateId,
                    currencyId: null,
                    accountId: null,
                    leadTypeId: defaultLeadTypeId,
                    assignTo: null
                )
                {
                    Id = Guid.NewGuid(),
                    IsConverted = false,
                    CreatedAt = DateTime.UtcNow,
                    CreatedBy = activeUserId,
                    TenantId = activeTenantId
                };

                result.Add(newLead);
                nextIndex++;
            }

            return result;
        }
    }
}
