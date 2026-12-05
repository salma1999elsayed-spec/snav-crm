using System;
using Microsoft.EntityFrameworkCore.Migrations;

#nullable disable

namespace CRM.Data.Migrations
{
    /// <inheritdoc />
    public partial class ActivityContactAndLead : Migration
    {
        /// <inheritdoc />
        protected override void Up(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.AddColumn<Guid>(
                name: "ContactId",
                schema: "CRM",
                table: "Activity",
                type: "uniqueidentifier",
                nullable: true);

            migrationBuilder.AddColumn<Guid>(
                name: "LeadId",
                schema: "CRM",
                table: "Activity",
                type: "uniqueidentifier",
                nullable: true);

            migrationBuilder.CreateIndex(
                name: "IX_Activity_ContactId",
                schema: "CRM",
                table: "Activity",
                column: "ContactId");

            migrationBuilder.CreateIndex(
                name: "IX_Activity_LeadId",
                schema: "CRM",
                table: "Activity",
                column: "LeadId");

            // The meetings already linked through the attendee tables are with that contact or lead.
            migrationBuilder.Sql(@"
UPDATE a SET ContactId = (SELECT TOP 1 ca.ContactId FROM CRM.ActivityContactAttendee ca WHERE ca.ActivityId = a.Id)
FROM CRM.Activity a
WHERE a.ContactId IS NULL AND EXISTS (SELECT 1 FROM CRM.ActivityContactAttendee ca WHERE ca.ActivityId = a.Id);

UPDATE a SET LeadId = (SELECT TOP 1 la.LeadId FROM CRM.ActivityLeadAttendee la WHERE la.ActivityId = a.Id)
FROM CRM.Activity a
WHERE a.LeadId IS NULL AND EXISTS (SELECT 1 FROM CRM.ActivityLeadAttendee la WHERE la.ActivityId = a.Id);
");
        }

        /// <inheritdoc />
        protected override void Down(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.DropIndex(
                name: "IX_Activity_ContactId",
                schema: "CRM",
                table: "Activity");

            migrationBuilder.DropIndex(
                name: "IX_Activity_LeadId",
                schema: "CRM",
                table: "Activity");

            migrationBuilder.DropColumn(
                name: "ContactId",
                schema: "CRM",
                table: "Activity");

            migrationBuilder.DropColumn(
                name: "LeadId",
                schema: "CRM",
                table: "Activity");
        }
    }
}
