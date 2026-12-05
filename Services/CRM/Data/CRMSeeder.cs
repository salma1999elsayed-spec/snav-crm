
using BuildingBlocks.CRM.StaticDetails.Shared;
using CRM.Data;
using CRM.Models;
using CRM.ModuleParameters.Models;
using Microsoft.EntityFrameworkCore;
using Task = System.Threading.Tasks.Task;

namespace GNavCRM.Data
{
    public class CRMSeeder : IDataSeeder
    {
        public virtual int Order => 0;
        ApplicationDbContext _context;
        public CRMSeeder(ApplicationDbContext context)
        {
            _context = context;
        }

        /// <summary>
        /// Gives new seeded rows their deterministic per-tenant ids (CRM.Shared.SeedIds): the same on every run and in
        /// every environment for this tenant, and never another tenant's, so every tenant can be seeded.
        /// </summary>
        private IReadOnlyList<T> Ids<T>(IEnumerable<T> rows, Func<T, string?> key) where T : BuildingBlocks.Core.Model.Aggregate<Guid> =>
            CRM.Shared.SeedIds.Assign(CRM.Shared.SeedIds.TenantOf(_context), rows, key);

        public async Task SeedAllAsync(CancellationToken cancellationToken = default)
        {
            // TEMPORARY: read-only check of where this tenant keeps CRM's tables and migration history.
            await MigrationStateDiagnostics.LogAsync(_context, cancellationToken);

            await seedAccountType();
            await seedActivityType();
            await seedActivityState();
            await seedTaskPriority();
            await seedOpportunityStage();
            // A tenant whose stages have nothing for the pipeline's Meet & Present gets it (PipelineStages).
            await CRM.OpportunityStage.PipelineStages.EnsureMeetAndPresentAsync(_context, cancellationToken);
            // Open, Pending Approval, Approved and Rejected, each added when the tenant lacks it (by name).
            await CRM.OpportunityState.ApprovalStates.EnsureAsync(_context, cancellationToken);
            await seedSector();
            await seedIndustry();
            await seedAccountClassification();
            await seedAccountLifecycleStatus();
            await seedQueue();
            await seedOpportunityType();
            await seedActivityPriority();
            await seedLeadSource();
            await seedSLeadState();
            await seedLeadType();
            await seedCurrency();
            await SeedModuleParameter();
            await _context.SaveChangesAsync();

            // for test only
            #region Test_Data
            await seedAccount();
            await _context.SaveChangesAsync();

            await seedLead();
            await _context.SaveChangesAsync();

            await seedContact();
            await _context.SaveChangesAsync();


            await seedActivitys();
            #endregion

            await seedActivitys();







            // await _context.SaveChangesAsync();
        }

        /// <summary>
        /// The common currencies, for a workspace with none yet (USD its corporate one): what an account's Currency is
        /// picked from. A workspace that has its own is left as it is.
        /// </summary>
        private async Task seedCurrency()
        {
            if (_context.Set<Currency>().Any()) { return; }
            var currencies = new List<Currency>
            {
                new("USD", "US Dollar", "$", 1m, isCorporate: true, isActive: true),
                new("EUR", "Euro", "€", 1m, isCorporate: false, isActive: true),
                new("GBP", "British Pound", "£", 1m, isCorporate: false, isActive: true),
                new("SAR", "Saudi Riyal", "ر.س", 1m, isCorporate: false, isActive: true),
                new("AED", "UAE Dirham", "د.إ", 1m, isCorporate: false, isActive: true),
                new("EGP", "Egyptian Pound", "E£", 1m, isCorporate: false, isActive: true),
            };
            await _context.Set<Currency>().AddRangeAsync(Ids(currencies, x => x.Code));
        }

        private async Task seedAccountType()
        {
            var lstProfiles = new List<AccountType>() {
                new AccountType("ACT-01","Company","شركات"),
                new AccountType("ACT-02","Individual","أفراد"),
            };
            if (!_context.Set<AccountType>().Any())
            {
                await _context.Set<AccountType>().AddRangeAsync(Ids(lstProfiles, x => $"{x.Code}|{x.Description}"));
            }
            // The standard types, added to every tenant that does not have them yet (by code, or by
            // name for one added by hand). Company and Individual stay for the accounts that use them.
            var have = _context.Set<AccountType>().Select(t => new { t.Code, t.Description }).ToList();
            foreach (var (code, name, arabicName) in CRM.AccountType.AccountTypeRules.StandardTypes)
            {
                var exists = have.Any(t => string.Equals(t.Code, code, StringComparison.OrdinalIgnoreCase)
                    || string.Equals((t.Description ?? "").Trim(), name, StringComparison.OrdinalIgnoreCase));
                if (!exists) await _context.Set<AccountType>().AddAsync(Ids(new[] { new AccountType(code, name, arabicName) }, x => $"{x.Code}|{x.Description}")[0]);
            }
        }



        private async Task seedActivitys()
        {


            List<Activity> activities = new List<Activity>
{
    new Activity(
        "ACT-000001",
        "Meeting Example Trading Company On Apr 20 2021 2:00PM",
        "اجتماع شركة المثال التجارية في Apr 20 2021 2:00PM",
        _context.Set<ActivityType>().ToArray()[0].Id,
        _context.Set<ActivityState>().ToArray()[0].Id,
        _context.Set<ActivityPriority>().ToArray()[0].Id,
        _context.Set<Account>().ToArray()[0].Id,
        new DateTime(2021, 12, 20, 14, 00, 00),
        new DateTime(2021, 12, 20, 16, 00, 00),
        false,
        "Subject",
        "Agenda",
        "Summary",
        "Result",
        "Interest",
        "Next Steps",
        new DateTime(2021, 12, 22),
        "Action Points",
        null,
        ""
    ),


};
            if (!_context.Set<Activity>().Any())
            {
                await _context.Set<Activity>().AddRangeAsync(Ids(activities, x => x.Code));
                await _context.SaveChangesAsync();

            }

        }

        /*        private async Task seedAccountType()
                {
                    var lstProfiles = new List<AccountType>() {
                        new AccountType("ACT-01","Company","شركات"),
                        new AccountType("ACT-02","Individual","أفراد"),
                    };
                    if (!_context.Set<AccountType>().Any())
                    {
                        await _context.Set<AccountType>().AddRangeAsync(lstProfiles);
                    }

                }
        */



        private async Task seedContact()
        {


            List<Contact> contacts = new List<Contact>
        {
            // Invented people: addresses on example.com, phone numbers in the fictional 555-01xx range.
            new Contact("CON-000001",_context.Set<Account>().ToArray()[0].Id, "Mr", "Jordan Avery", "jordan.avery@example.com", "+1-202-555-0110", "1234", "+1-202-555-0111", "+1-202-555-0112", "Account Manager"),
            new Contact("CON-000003",_context.Set<Account>().ToArray()[0].Id, "Mrs", "Morgan Blake", "morgan.blake@example.com", "+1-202-555-0120", "1234", "+1-202-555-0121", "+1-202-555-0122", "General Manager"),
            new Contact("CON-000004",_context.Set<Account>().ToArray()[0].Id, "Dr", "Casey Reed", "casey.reed@example.com", "+1-202-555-0130", "", "+1-202-555-0131", "+1-202-555-0132", "General Manager"),
            // Add more contacts here
        };


            if (!_context.Set<Contact>().Any())
            {
                await _context.Set<Contact>().AddRangeAsync(Ids(contacts, x => $"{x.Code}|{x.FullName}"));
            }

        }
        private async Task seedAccount()
        {

            List<Account> accounts = new List<Account>
{
    // An invented company on example.com.
    new Account("ACC-000001","Example Trading Company","شركة المثال التجارية","info@exampletrading.example.com","+1-202-555-0100","+1-202-555-0101","www.exampletrading.example.com","","",30,10000000.00m,"","","","","","","","","","","","ut=embed","",_context.Set<AccountType>().ToArray()[0].Id, _context.Set<Sector>().ToArray()[0].Id)

};
            if (!_context.Set<Account>().Any())
            {
                await _context.Set<Account>().AddRangeAsync(Ids(accounts, x => $"{x.Code}|{x.Description}"));
            }

        }

        private object Guid(string v)
        {
            throw new NotImplementedException();
        }

        private async Task seedActivityState()
        {
            var lstProfiles = new List<ActivityState>() {
                new ActivityState("ACT-000001","Open","مفتوح"),
                new ActivityState("ACT-000002","Completed","مغلق"),
            };
            if (!_context.Set<ActivityState>().Any())
            {
                await _context.Set<ActivityState>().AddRangeAsync(Ids(lstProfiles, x => $"{x.Code}|{x.Description}"));
            }

        }

        private async Task seedActivityType()
        {


            var lstProfiles = new List<ActivityType>() {
                new ActivityType("ACT-000001","Phone Call","مكالمة"),
                new ActivityType("ACT-000002","Meeting","اجتماع"),
                new ActivityType("ACT-000003","Event","حدث"),
                new ActivityType("ACT-000004","Customer Visit","زيارة عميل"),
            };
            if (!_context.Set<ActivityType>().Any())
            {
                await _context.Set<ActivityType>().AddRangeAsync(Ids(lstProfiles, x => $"{x.Code}|{x.Description}"));
            }

        }

        private async Task seedActivityPriority()
        {


            var lstProfiles = new List<ActivityPriority>() {
                new ActivityPriority("ACT-000001","Low","منخفض"),
                new ActivityPriority("ACT-000002","Normal","عادي"),
                new ActivityPriority("ACT-000003","High","عالي"),
            };
            if (!_context.Set<ActivityPriority>().Any())
            {
                await _context.Set<ActivityPriority>().AddRangeAsync(Ids(lstProfiles, x => $"{x.Code}|{x.Description}"));
            }

        }

        private async Task seedOpportunityType()
        {


            var lstProfiles = new List<OpportunityType>() {
                new OpportunityType("OPP-000001","Existing Business","أعمال موجودة"),
                new OpportunityType("OPP-000001","New Business","أعمال جديدة"),
            };
            if (!_context.Set<OpportunityType>().Any())
            {
                await _context.Set<OpportunityType>().AddRangeAsync(Ids(lstProfiles, x => $"{x.Code}|{x.Description}"));
            }

        }
        private async Task seedOpportunityStage()
        {


            var lstProfiles = new List<OpportunityStage>() {
                new OpportunityStage("ACT-000001","Prospecting","التنقيب"),
                new OpportunityStage("ACT-000002","Value Proposition","الأهلية"),
                new OpportunityStage("ACT-000003","Value Proposition","تحليل الاحتياج"),
                new OpportunityStage("ACT-000004","Value Proposition","افتراض القيمة"),
                new OpportunityStage("ACT-000005","Perception Analysis","لدى صناع القرار"),
                new OpportunityStage("ACT-000006","Perception Analysis","تحليل علمي"),
                new OpportunityStage("ACT-000007","Proposal/Price Quote","اقتراح/تحديد سعر"),
                new OpportunityStage("ACT-000008","Negotiation/Review","تفاوض/نظرة عامة"),
                new OpportunityStage("ACT-000009","Closed Won","اقفال بالفوز"),
                new OpportunityStage("ACT-000010","Closed Lost","اقفال بالخسارة"),

            };
            if (!_context.Set<OpportunityStage>().Any())
            {
                await _context.Set<OpportunityStage>().AddRangeAsync(Ids(lstProfiles, x => $"{x.Code}|{x.Description}"));
            }

        }

        private async Task seedTaskPriority()
        {


            var lstProfiles = new List<TaskPriority>() {
                new TaskPriority("TAS-000001","Low","منخفض"),
                new TaskPriority("TAS-000002","Medium","متوسط"),
                new TaskPriority("TAS-000003","High","مرتفع"),
            };
            if (!_context.Set<TaskPriority>().Any())
            {
                await _context.Set<TaskPriority>().AddRangeAsync(Ids(lstProfiles, x => $"{x.Code}|{x.Description}"));
            }

        }

        /// <summary>
        /// The standard CRM industry list (Account Industry picklist). Sector stays what
        /// it is here — government or private — and is a separate field.
        /// </summary>
        private async Task seedIndustry()
        {
            var lstProfiles = new List<Industry>() {
                new Industry("IND-001", "Agriculture", "الزراعة"),
                new Industry("IND-002", "Apparel", "الملابس"),
                new Industry("IND-003", "Banking", "البنوك"),
                new Industry("IND-004", "Biotechnology", "التقنية الحيوية"),
                new Industry("IND-005", "Chemicals", "الكيماويات"),
                new Industry("IND-006", "Communications", "الاتصالات"),
                new Industry("IND-007", "Construction", "المقاولات والبناء"),
                new Industry("IND-008", "Consulting", "الاستشارات"),
                new Industry("IND-009", "Education", "التعليم"),
                new Industry("IND-010", "Electronics", "الإلكترونيات"),
                new Industry("IND-011", "Energy", "الطاقة"),
                new Industry("IND-012", "Engineering", "الهندسة"),
                new Industry("IND-013", "Entertainment", "الترفيه"),
                new Industry("IND-014", "Environmental", "البيئة"),
                new Industry("IND-015", "Finance", "المالية"),
                new Industry("IND-016", "Food & Beverage", "الأغذية والمشروبات"),
                new Industry("IND-017", "Government", "الحكومة"),
                new Industry("IND-018", "Healthcare", "الرعاية الصحية"),
                new Industry("IND-019", "Hospitality", "الضيافة"),
                new Industry("IND-020", "Insurance", "التأمين"),
                new Industry("IND-021", "Machinery", "المعدات والآلات"),
                new Industry("IND-022", "Manufacturing", "التصنيع"),
                new Industry("IND-023", "Media", "الإعلام"),
                new Industry("IND-024", "Not For Profit", "غير ربحي"),
                new Industry("IND-025", "Real Estate", "العقارات"),
                new Industry("IND-026", "Retail", "التجزئة"),
                new Industry("IND-027", "Shipping", "الشحن"),
                new Industry("IND-028", "Technology", "التقنية"),
                new Industry("IND-029", "Telecommunications", "الاتصالات السلكية واللاسلكية"),
                new Industry("IND-030", "Transportation", "النقل"),
                new Industry("IND-031", "Utilities", "المرافق"),
                new Industry("IND-032", "Other", "أخرى"),
            };
            if (!_context.Set<Industry>().Any())
            {
                await _context.Set<Industry>().AddRangeAsync(Ids(lstProfiles, x => $"{x.Code}|{x.Description}"));
            }
        }

        /// <summary>The account Rating: how promising the account is (Hot / Warm / Cold).</summary>
        private async Task seedAccountClassification()
        {
            var lstProfiles = new List<AccountClassification>() {
                new AccountClassification("RAT-001", "Hot", "ساخن"),
                new AccountClassification("RAT-002", "Warm", "دافئ"),
                new AccountClassification("RAT-003", "Cold", "بارد"),
            };
            if (!_context.Set<AccountClassification>().Any())
            {
                await _context.Set<AccountClassification>().AddRangeAsync(Ids(lstProfiles, x => $"{x.Code}|{x.Description}"));
            }
        }

        /// <summary>Where the account stands with us, from first contact to a former customer.</summary>
        private async Task seedAccountLifecycleStatus()
        {
            var lstProfiles = new List<AccountLifecycleStatus>() {
                new AccountLifecycleStatus("LCS-001", "Prospect", "عميل محتمل"),
                new AccountLifecycleStatus("LCS-002", "Active Customer", "عميل نشط"),
                new AccountLifecycleStatus("LCS-003", "Inactive Customer", "عميل غير نشط"),
                new AccountLifecycleStatus("LCS-004", "Former Customer", "عميل سابق"),
            };
            if (!_context.Set<AccountLifecycleStatus>().Any())
            {
                await _context.Set<AccountLifecycleStatus>().AddRangeAsync(Ids(lstProfiles, x => $"{x.Code}|{x.Description}"));
            }
        }

        /// <summary>
        /// The queues a tenant starts with: two for leads and two for cases, as the app offers them
        /// when a record is assigned to a queue. Members are added per tenant, since they are users.
        /// </summary>
        private async Task seedQueue()
        {
            var lstProfiles = new List<CRM.Models.Queue>() {
                new CRM.Models.Queue("Sales Lead Queue", "New leads waiting for a sales rep", true) { SupportedObjects = "lead" },
                new CRM.Models.Queue("VIP Leads Queue", "High-value leads for senior reps", true) { SupportedObjects = "lead" },
                new CRM.Models.Queue("Support Case Queue", "Customer cases waiting for an agent", true) { SupportedObjects = "case" },
                new CRM.Models.Queue("Network Support Queue", "Network and connectivity cases", true) { SupportedObjects = "case" },
            };
            if (!_context.Set<CRM.Models.Queue>().Any())
            {
                await _context.Set<CRM.Models.Queue>().AddRangeAsync(Ids(lstProfiles, x => x.Name));
            }
        }

        private async Task seedSector()
        {
            var lstProfiles = new List<Sector>() {
                new Sector("SEC-000001","Government","حكومي"),
                new Sector("SEC-000002","Individual","قطاع خاص"),
            };
            if (!_context.Set<Sector>().Any())
            {
                await _context.Set<Sector>().AddRangeAsync(Ids(lstProfiles, x => $"{x.Code}|{x.Description}"));
            }

        }

        private async Task seedLeadSource()
        {




            List<LeadSource> leadSources = new List<LeadSource>
            {
                new LeadSource("LEA-000001", "Advertisement", "إعلانات"),
                new LeadSource("LEA-000002", "Employee Referral", "توجيه موظف"),
                new LeadSource("LEA-000003", "External Referral", "توجيه خارجي"),
                new LeadSource("LEA-000004", "Partner", "شريك"),
                new LeadSource("LEA-000005", "Public Relations", "علاقات عامة"),
                new LeadSource("LEA-000006", "Seminar - Internal", "مؤتمر داخلي"),
                new LeadSource("LEA-000007", "Seminar - Partner", "مؤتمر خارجي"),
                new LeadSource("LEA-000008", "Trade Show", "عرض تجاري"),
                new LeadSource("LEA-000009", "Web", "الشبكة العنكبوتية"),
                new LeadSource("LEA-000010", "Word Of Mouth", "توصية عابرة"),
                new LeadSource("LEA-000011", "Other", "أخرى")
            };
            if (!_context.Set<LeadSource>().Any())
            {
                await _context.Set<LeadSource>().AddRangeAsync(Ids(leadSources, x => $"{x.Code}|{x.Description}"));
            }

        }

        private async Task seedSLeadState()
        {
            List<LeadState> leadStates = new List<LeadState>
    {
        new LeadState("LEA-000001", "New", "جديد"),
        new LeadState("LEA-000002", "Contacted", "تم التواصل"),
        new LeadState("LEA-000003", "Nurturing", "قيد المتابعة"),
        new LeadState("LEA-000004", "Qualified", "مؤهل"),
        new LeadState("LEA-000005", "Unqualified", "غير مؤهل"),
    };
            // Each standard state the tenant lacks is added, not only when it has none at all. A tenant
            // without "New" offered no New in the Lead Status list, and a lead created without a
            // status took whichever state came first, Unqualified on staging.
            var existing = (await _context.Set<LeadState>().Select(x => x.Description).ToListAsync())
                .Where(d => !string.IsNullOrWhiteSpace(d))
                .Select(d => d!.Trim().ToLowerInvariant())
                .ToHashSet();
            var missing = leadStates.Where(s => !existing.Contains(s.Description!.ToLowerInvariant())).ToList();
            if (missing.Any())
            {
                await _context.Set<LeadState>().AddRangeAsync(Ids(missing, x => $"{x.Code}|{x.Description}"));
            }
        }
        

        private async Task seedLeadType()
        {


            List<LeadType> leadTypes = new List<LeadType>
{
    new LeadType("LEA-000001", "Government", "حكومي"),
    new LeadType("LEA-000002", "Private", "خاص"),
    new LeadType("LEA-000003", "Both", "الكل")
};
            if (!_context.Set<LeadType>().Any())
            {
                await _context.Set<LeadType>().AddRangeAsync(Ids(leadTypes, x => $"{x.Code}|{x.Description}"));
            }

        }





        private async Task seedLead()
        {
            List<Lead> leads = new List<Lead>
    {
        new Lead(
            "Alex", "Rivera", "Example Trading",    // FirstName, LastName, Company (invented)
            null, "Sales Manager", "https://exampletrading.example.com", // Salutation, Title, Website
            "LEA-000003", "Lead From Example Trading Apr 14, 2014", "مبادرة رقم 3", // Code, Description, ArabicDescription
            100000.00m, new DateTime(2021, 10, 13), "Lead From Example Trading Apr 14, 2014", // Amount, ExpectedCloseDate, Note
            "+1-202-555-0140", "alex.rivera@example.com", // Phone, Email
            null, "Riyadh", null, "Saudi Arabia", null, // Street, City, StateProvince, Country, ZipPostalCode
            null, null, null, false,                // Industry, NumberOfEmployees, AnnualRevenue, EmailOptOut
            _context.Set<LeadSource>().ToArray()[0].Id, _context.Set<LeadState>().ToArray()[0].Id,
            "1", _context.Set<Account>().ToArray()[0].Id, _context.Set<LeadType>().ToArray()[0].Id, "3"),

        new Lead(
            "Taylor", "Brooks", "Example Trading",
            null, "Procurement Officer", null,
            "LEA-000004", "Lead Description 1", "مبادرة رقم 4",
            2791363.00m, new DateTime(2021, 01, 13), "Lead Note 1",
            "+1-202-555-0150", "taylor.brooks@example.com",
            null, "Jeddah", null, "Saudi Arabia", null,
            null, null, null, false,
            _context.Set<LeadSource>().ToArray()[1].Id, _context.Set<LeadState>().ToArray()[1].Id,
            "2", _context.Set<Account>().ToArray()[0].Id, _context.Set<LeadType>().ToArray()[1].Id, "1"),

        new Lead(
            "Jamie", "Quinn", "Example Trading",
            null, "IT Director", null,
            "LEA-000005", "Lead Description 1", "مبادرة رقم 5",
            291707.00m, new DateTime(2021, 03, 23), "Lead Note 1",
            "+1-202-555-0160", "jamie.quinn@example.com",
            null, "Dammam", null, "Saudi Arabia", null,
            null, null, null, false,
            _context.Set<LeadSource>().ToArray()[2].Id, _context.Set<LeadState>().ToArray()[2].Id,
            "2", _context.Set<Account>().ToArray()[0].Id, _context.Set<LeadType>().ToArray()[2].Id, "1"),
    };
            if (!_context.Set<Lead>().Any())
            {
                await _context.Set<Lead>().AddRangeAsync(Ids(leads, x => $"{x.Code}|{x.Description}"));
            }
        }




        public async Task SeedModuleParameter()
        {
            List<ModuleParameter> moduleParameters = new List<ModuleParameter>()
            {
                new ModuleParameter
                {
                    Name = SdModuleParameterName.IsLinkedWithSNavCompany,
                    Value = false.ToString(),
                    Description = "Whether the system is linked with an external HR company; when it is, users and departments cannot be edited here.",
                    ValueType = ValueTypeModel.Boolean
                }
           
            };


            // Each tenant gets every parameter it lacks (by name), with its own seed id. Lookups go by name, or by the
            // parameter's well-known id, which ModuleParameterLookup maps to the name (WellKnownModuleParameters).
            var existingNames = await _context.Set<ModuleParameter>().Select(p => p.Name).ToListAsync();
            moduleParameters.RemoveAll(p => existingNames.Contains(p.Name));

            if (moduleParameters.Count > 0)
            {
                await _context.Set<ModuleParameter>().AddRangeAsync(Ids(moduleParameters, x => x.Name));
                await _context.SaveChangesAsync();
            }
        }









        public async Task SeedAllAsync<TContext>(TContext context, CancellationToken cancellationToken) where TContext : DbContext, IDbContext
        {
            await (new CRMSeeder(context as ApplicationDbContext)).SeedAllAsync(cancellationToken);
        }
    }
}
