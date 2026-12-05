using Microsoft.EntityFrameworkCore.Migrations;

#nullable disable

namespace CRM.Data.Migrations
{
    /// <inheritdoc />
    public partial class ConvertedLeadActivitiesOnConvertedAccount : Migration
    {
        /// <inheritdoc />
        protected override void Up(MigrationBuilder migrationBuilder)
        {
            // A converted lead's tasks, calls, emails and meetings are on the account it became, also
            // where they named another one (the lead's earlier account, or a Related To picked when
            // logged): such a call was on the contact and the opportunity but not on their account.
            migrationBuilder.Sql(@"
UPDATE t SET AccountId = l.AccountId
FROM CRM.Task t JOIN CRM.Lead l ON l.Id = t.LeadId
WHERE l.IsConverted = 1 AND l.AccountId IS NOT NULL AND (t.AccountId IS NULL OR t.AccountId <> l.AccountId);

UPDATE e SET AccountId = l.AccountId
FROM CRM.EmailMessage e JOIN CRM.Lead l ON l.Id = e.LeadId
WHERE l.IsConverted = 1 AND l.AccountId IS NOT NULL AND (e.AccountId IS NULL OR e.AccountId <> l.AccountId);

UPDATE a SET AccountId = l.AccountId
FROM CRM.Activity a
JOIN CRM.ActivityLeadAttendee la ON la.ActivityId = a.Id
JOIN CRM.Lead l ON l.Id = la.LeadId
WHERE l.IsConverted = 1 AND l.AccountId IS NOT NULL AND (a.AccountId IS NULL OR a.AccountId <> l.AccountId);
");
        }

        /// <inheritdoc />
        protected override void Down(MigrationBuilder migrationBuilder)
        {

        }
    }
}
