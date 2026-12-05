using Microsoft.EntityFrameworkCore.Migrations;

#nullable disable

namespace CRM.Data.Migrations
{
    /// <inheritdoc />
    public partial class ConvertedLeadAddressOntoContactAndAccount : Migration
    {
        /// <inheritdoc />
        protected override void Up(MigrationBuilder migrationBuilder)
        {
            // Leads converted before the conversion carried the lead onto its records (CopyLeadOntoRecords)
            // have a contact without the mailing address or owner, and an account without the billing
            // address: the lead read "Cairo, Egypt" and its contact "Mailing Address —". The link to the
            // contact was only filled where the lead had its account, which the older conversion did not
            // set; a lead converted that way is linked by its email here.
            migrationBuilder.Sql(@"
UPDATE l SET ConvertedContactId = (
    SELECT TOP 1 c.Id FROM CRM.Contact c
    WHERE c.Email = l.Email AND (l.AccountId IS NULL OR c.AccountId = l.AccountId)
    ORDER BY c.CreatedAt DESC)
FROM CRM.Lead l
WHERE l.IsConverted = 1 AND l.ConvertedContactId IS NULL AND ISNULL(l.Email, '') <> '';

UPDATE l SET AccountId = c.AccountId
FROM CRM.Lead l JOIN CRM.Contact c ON c.Id = l.ConvertedContactId
WHERE l.IsConverted = 1 AND l.AccountId IS NULL AND c.AccountId IS NOT NULL;
");

            // What a conversion carries from the lead, only where the record has no value of its own
            // (the same rule as CopyLeadOntoRecords), so nothing anyone typed since is overwritten.
            migrationBuilder.Sql(@"
UPDATE c SET
    MailingStreet  = COALESCE(NULLIF(LTRIM(RTRIM(c.MailingStreet)), ''),  NULLIF(LTRIM(RTRIM(l.Street)), '')),
    MailingCity    = COALESCE(NULLIF(LTRIM(RTRIM(c.MailingCity)), ''),    NULLIF(LTRIM(RTRIM(l.City)), '')),
    MailingState   = COALESCE(NULLIF(LTRIM(RTRIM(c.MailingState)), ''),   NULLIF(LTRIM(RTRIM(l.StateProvince)), '')),
    MailingZip     = COALESCE(NULLIF(LTRIM(RTRIM(c.MailingZip)), ''),     NULLIF(LTRIM(RTRIM(l.ZipPostalCode)), '')),
    MailingCountry = COALESCE(NULLIF(LTRIM(RTRIM(c.MailingCountry)), ''), NULLIF(NULLIF(LTRIM(RTRIM(l.Country)), ''), '--None--')),
    Owner          = COALESCE(NULLIF(LTRIM(RTRIM(c.Owner)), ''),          NULLIF(LTRIM(RTRIM(l.AssignTo)), '')),
    Salutation     = COALESCE(NULLIF(LTRIM(RTRIM(c.Salutation)), ''),     NULLIF(LTRIM(RTRIM(l.Salutation)), '')),
    Phone          = COALESCE(NULLIF(LTRIM(RTRIM(c.Phone)), ''),          NULLIF(LTRIM(RTRIM(l.Phone)), '')),
    LeadSourceId   = COALESCE(c.LeadSourceId, l.LeadSourceId)
FROM CRM.Contact c JOIN CRM.Lead l ON l.ConvertedContactId = c.Id
WHERE l.IsConverted = 1;

UPDATE a SET
    BillingStreet  = COALESCE(NULLIF(LTRIM(RTRIM(a.BillingStreet)), ''),  NULLIF(LTRIM(RTRIM(l.Street)), '')),
    BillingCity    = COALESCE(NULLIF(LTRIM(RTRIM(a.BillingCity)), ''),    NULLIF(LTRIM(RTRIM(l.City)), '')),
    BillingState   = COALESCE(NULLIF(LTRIM(RTRIM(a.BillingState)), ''),   NULLIF(LTRIM(RTRIM(l.StateProvince)), '')),
    BillingZip     = COALESCE(NULLIF(LTRIM(RTRIM(a.BillingZip)), ''),     NULLIF(LTRIM(RTRIM(l.ZipPostalCode)), '')),
    BillingCountry = COALESCE(NULLIF(LTRIM(RTRIM(a.BillingCountry)), ''), NULLIF(NULLIF(LTRIM(RTRIM(l.Country)), ''), '--None--')),
    Url            = COALESCE(NULLIF(LTRIM(RTRIM(a.Url)), ''),            NULLIF(LTRIM(RTRIM(l.Website)), '')),
    TotalEmployees = COALESCE(a.TotalEmployees, l.NumberOfEmployees),
    AnnualRevenue  = COALESCE(a.AnnualRevenue, l.AnnualRevenue)
FROM CRM.Account a JOIN CRM.Lead l ON l.AccountId = a.Id
WHERE l.IsConverted = 1;
");

            // The leads linked above: their tasks, emails and meetings move onto what they became,
            // as AddLeadConversionLinksAndActivityRollup did for the others.
            migrationBuilder.Sql(@"
UPDATE t SET ContactId = COALESCE(t.ContactId, l.ConvertedContactId),
             OpportunityId = COALESCE(t.OpportunityId, l.ConvertedOpportunityId),
             AccountId = COALESCE(t.AccountId, l.AccountId)
FROM CRM.Task t JOIN CRM.Lead l ON l.Id = t.LeadId
WHERE l.IsConverted = 1;

UPDATE e SET ContactId = COALESCE(e.ContactId, l.ConvertedContactId),
             OpportunityId = COALESCE(e.OpportunityId, l.ConvertedOpportunityId),
             AccountId = COALESCE(e.AccountId, l.AccountId)
FROM CRM.EmailMessage e JOIN CRM.Lead l ON l.Id = e.LeadId
WHERE l.IsConverted = 1;

UPDATE a SET OpportunityId = COALESCE(a.OpportunityId, l.ConvertedOpportunityId),
             AccountId = COALESCE(a.AccountId, l.AccountId)
FROM CRM.Activity a
JOIN CRM.ActivityLeadAttendee la ON la.ActivityId = a.Id
JOIN CRM.Lead l ON l.Id = la.LeadId
WHERE l.IsConverted = 1;
");
        }

        /// <inheritdoc />
        protected override void Down(MigrationBuilder migrationBuilder)
        {
            // Data only: the filled fields are kept.
        }
    }
}
