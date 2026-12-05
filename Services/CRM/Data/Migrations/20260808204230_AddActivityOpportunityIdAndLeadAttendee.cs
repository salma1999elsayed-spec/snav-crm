using System;
using Microsoft.EntityFrameworkCore.Migrations;

#nullable disable

namespace CRM.Data.Migrations
{
    /// <inheritdoc />
    public partial class AddActivityOpportunityIdAndLeadAttendee : Migration
    {
        /// <inheritdoc />
        protected override void Up(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.AddColumn<Guid>(
                name: "OpportunityId",
                schema: "CRM",
                table: "Activity",
                type: "uniqueidentifier",
                nullable: true);

            migrationBuilder.CreateTable(
                name: "ActivityLeadAttendee",
                schema: "CRM",
                columns: table => new
                {
                    Id = table.Column<Guid>(type: "uniqueidentifier", nullable: false),
                    ActivityId = table.Column<Guid>(type: "uniqueidentifier", nullable: true),
                    LeadId = table.Column<Guid>(type: "uniqueidentifier", nullable: true),
                    CreatedAt = table.Column<DateTime>(type: "datetime2", nullable: false),
                    CreatedBy = table.Column<string>(type: "nvarchar(250)", maxLength: 250, nullable: false),
                    LastModified = table.Column<DateTime>(type: "datetime2", nullable: true),
                    LastModifiedBy = table.Column<string>(type: "nvarchar(250)", maxLength: 250, nullable: true),
                    TenantId = table.Column<string>(type: "nvarchar(250)", maxLength: 250, nullable: false)
                },
                constraints: table =>
                {
                    table.PrimaryKey("PK_ActivityLeadAttendee", x => x.Id);
                    table.ForeignKey(
                        name: "FK_ActivityLeadAttendee_Activity_ActivityId",
                        column: x => x.ActivityId,
                        principalSchema: "CRM",
                        principalTable: "Activity",
                        principalColumn: "Id");
                    table.ForeignKey(
                        name: "FK_ActivityLeadAttendee_Lead_LeadId",
                        column: x => x.LeadId,
                        principalSchema: "CRM",
                        principalTable: "Lead",
                        principalColumn: "Id");
                });

            migrationBuilder.CreateIndex(
                name: "IX_Activity_OpportunityId",
                schema: "CRM",
                table: "Activity",
                column: "OpportunityId");

            migrationBuilder.CreateIndex(
                name: "IX_ActivityLeadAttendee_ActivityId",
                schema: "CRM",
                table: "ActivityLeadAttendee",
                column: "ActivityId");

            migrationBuilder.CreateIndex(
                name: "IX_ActivityLeadAttendee_LeadId",
                schema: "CRM",
                table: "ActivityLeadAttendee",
                column: "LeadId");

            migrationBuilder.CreateIndex(
                name: "IX_ActivityLeadAttendee_TenantId",
                schema: "CRM",
                table: "ActivityLeadAttendee",
                column: "TenantId");

            migrationBuilder.AddForeignKey(
                name: "FK_Activity_Opportunity_OpportunityId",
                schema: "CRM",
                table: "Activity",
                column: "OpportunityId",
                principalSchema: "CRM",
                principalTable: "Opportunity",
                principalColumn: "Id");
        }

        /// <inheritdoc />
        protected override void Down(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.DropForeignKey(
                name: "FK_Activity_Opportunity_OpportunityId",
                schema: "CRM",
                table: "Activity");

            migrationBuilder.DropTable(
                name: "ActivityLeadAttendee",
                schema: "CRM");

            migrationBuilder.DropIndex(
                name: "IX_Activity_OpportunityId",
                schema: "CRM",
                table: "Activity");

            migrationBuilder.DropColumn(
                name: "OpportunityId",
                schema: "CRM",
                table: "Activity");
        }
    }
}
