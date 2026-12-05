using System;
using Microsoft.EntityFrameworkCore.Migrations;

#nullable disable

namespace CRM.Data.Migrations
{
    /// <inheritdoc />
    public partial class AddLeadConversionLinksAndActivityRollup : Migration
    {
        /// <inheritdoc />
        protected override void Up(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.AddColumn<Guid>(
                name: "ConvertedContactId",
                schema: "CRM",
                table: "Lead",
                type: "uniqueidentifier",
                nullable: true);

            migrationBuilder.AddColumn<Guid>(
                name: "ConvertedOpportunityId",
                schema: "CRM",
                table: "Lead",
                type: "uniqueidentifier",
                nullable: true);

            // What each converted lead became, for leads converted before it was recorded: the contact
            // of its account with its email or phone, else the one its activities were moved to; the
            // opportunity its activities were moved to, else its account's only one.
            migrationBuilder.Sql(@"
UPDATE l SET ConvertedContactId = (
    SELECT TOP 1 c.Id FROM CRM.Contact c
    WHERE c.AccountId = l.AccountId
      AND ((ISNULL(l.Email, '') <> '' AND c.Email = l.Email) OR (ISNULL(l.Phone, '') <> '' AND c.Phone = l.Phone))
    ORDER BY c.CreatedAt DESC)
FROM CRM.Lead l
WHERE l.IsConverted = 1 AND l.ConvertedContactId IS NULL AND l.AccountId IS NOT NULL;

UPDATE l SET ConvertedContactId = (
    SELECT TOP 1 t.ContactId FROM CRM.Task t
    WHERE t.LeadId = l.Id AND t.ContactId IS NOT NULL ORDER BY t.LastModified DESC)
FROM CRM.Lead l
WHERE l.IsConverted = 1 AND l.ConvertedContactId IS NULL;

UPDATE l SET ConvertedOpportunityId = (
    SELECT TOP 1 t.OpportunityId FROM CRM.Task t
    WHERE t.LeadId = l.Id AND t.OpportunityId IS NOT NULL ORDER BY t.LastModified DESC)
FROM CRM.Lead l
WHERE l.IsConverted = 1 AND l.ConvertedOpportunityId IS NULL;

UPDATE l SET ConvertedOpportunityId = (SELECT TOP 1 o.Id FROM CRM.Opportunity o WHERE o.AccountId = l.AccountId)
FROM CRM.Lead l
WHERE l.IsConverted = 1 AND l.ConvertedOpportunityId IS NULL AND l.AccountId IS NOT NULL
  AND (SELECT COUNT(*) FROM CRM.Opportunity o WHERE o.AccountId = l.AccountId) = 1;
");

            // A converted lead's tasks, calls, emails and meetings, also those logged after the
            // conversion, are on what it became.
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

            // An activity on a contact or an opportunity is its account's too (Salesforce Activity.AccountId).
            migrationBuilder.Sql(@"
UPDATE t SET AccountId = c.AccountId
FROM CRM.Task t JOIN CRM.Contact c ON c.Id = t.ContactId
WHERE t.AccountId IS NULL AND c.AccountId IS NOT NULL;

UPDATE t SET AccountId = o.AccountId
FROM CRM.Task t JOIN CRM.Opportunity o ON o.Id = t.OpportunityId
WHERE t.AccountId IS NULL AND o.AccountId IS NOT NULL;

UPDATE e SET AccountId = c.AccountId
FROM CRM.EmailMessage e JOIN CRM.Contact c ON c.Id = e.ContactId
WHERE e.AccountId IS NULL AND c.AccountId IS NOT NULL;

UPDATE e SET AccountId = o.AccountId
FROM CRM.EmailMessage e JOIN CRM.Opportunity o ON o.Id = e.OpportunityId
WHERE e.AccountId IS NULL AND o.AccountId IS NOT NULL;

UPDATE a SET AccountId = o.AccountId
FROM CRM.Activity a JOIN CRM.Opportunity o ON o.Id = a.OpportunityId
WHERE a.AccountId IS NULL AND o.AccountId IS NOT NULL;

UPDATE a SET AccountId = (
    SELECT TOP 1 c.AccountId FROM CRM.ActivityContactAttendee ca JOIN CRM.Contact c ON c.Id = ca.ContactId
    WHERE ca.ActivityId = a.Id AND c.AccountId IS NOT NULL)
FROM CRM.Activity a
WHERE a.AccountId IS NULL;
");
        }

        /// <inheritdoc />
        protected override void Down(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.DropColumn(
                name: "ConvertedContactId",
                schema: "CRM",
                table: "Lead");

            migrationBuilder.DropColumn(
                name: "ConvertedOpportunityId",
                schema: "CRM",
                table: "Lead");
        }
    }
}
