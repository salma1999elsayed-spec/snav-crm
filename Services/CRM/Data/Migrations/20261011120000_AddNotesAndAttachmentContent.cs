using System;
using Microsoft.EntityFrameworkCore.Migrations;

#nullable disable

namespace CRM.Data.Migrations
{
    /// <inheritdoc />
    public partial class AddNotesAndAttachmentContent : Migration
    {
        /// <inheritdoc />
        protected override void Up(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.AddColumn<Guid>(
                name: "CampaignId",
                schema: "CRM",
                table: "Attachment",
                type: "uniqueidentifier",
                nullable: true);

            migrationBuilder.AddColumn<Guid>(
                name: "CaseId",
                schema: "CRM",
                table: "Attachment",
                type: "uniqueidentifier",
                nullable: true);

            migrationBuilder.AddColumn<byte[]>(
                name: "Content",
                schema: "CRM",
                table: "Attachment",
                type: "varbinary(max)",
                nullable: true);

            migrationBuilder.CreateTable(
                name: "Note",
                schema: "CRM",
                columns: table => new
                {
                    Id = table.Column<Guid>(type: "uniqueidentifier", nullable: false),
                    Title = table.Column<string>(type: "nvarchar(255)", maxLength: 255, nullable: false),
                    Body = table.Column<string>(type: "nvarchar(max)", maxLength: 32000, nullable: true),
                    LeadId = table.Column<Guid>(type: "uniqueidentifier", nullable: true),
                    ContactId = table.Column<Guid>(type: "uniqueidentifier", nullable: true),
                    AccountId = table.Column<Guid>(type: "uniqueidentifier", nullable: true),
                    OpportunityId = table.Column<Guid>(type: "uniqueidentifier", nullable: true),
                    CampaignId = table.Column<Guid>(type: "uniqueidentifier", nullable: true),
                    CaseId = table.Column<Guid>(type: "uniqueidentifier", nullable: true),
                    CreatedAt = table.Column<DateTime>(type: "datetime2", nullable: false),
                    CreatedBy = table.Column<string>(type: "nvarchar(250)", maxLength: 250, nullable: false),
                    LastModified = table.Column<DateTime>(type: "datetime2", nullable: true),
                    LastModifiedBy = table.Column<string>(type: "nvarchar(250)", maxLength: 250, nullable: true),
                    TenantId = table.Column<string>(type: "nvarchar(250)", maxLength: 250, nullable: false)
                },
                constraints: table =>
                {
                    table.PrimaryKey("PK_Note", x => x.Id);
                });

            migrationBuilder.CreateIndex(
                name: "IX_Attachment_CampaignId",
                schema: "CRM",
                table: "Attachment",
                column: "CampaignId");

            migrationBuilder.CreateIndex(
                name: "IX_Attachment_CaseId",
                schema: "CRM",
                table: "Attachment",
                column: "CaseId");

            migrationBuilder.CreateIndex(
                name: "IX_Note_AccountId",
                schema: "CRM",
                table: "Note",
                column: "AccountId");

            migrationBuilder.CreateIndex(
                name: "IX_Note_CampaignId",
                schema: "CRM",
                table: "Note",
                column: "CampaignId");

            migrationBuilder.CreateIndex(
                name: "IX_Note_CaseId",
                schema: "CRM",
                table: "Note",
                column: "CaseId");

            migrationBuilder.CreateIndex(
                name: "IX_Note_ContactId",
                schema: "CRM",
                table: "Note",
                column: "ContactId");

            migrationBuilder.CreateIndex(
                name: "IX_Note_LeadId",
                schema: "CRM",
                table: "Note",
                column: "LeadId");

            migrationBuilder.CreateIndex(
                name: "IX_Note_OpportunityId",
                schema: "CRM",
                table: "Note",
                column: "OpportunityId");

            migrationBuilder.CreateIndex(
                name: "IX_Note_TenantId",
                schema: "CRM",
                table: "Note",
                column: "TenantId");
        }

        /// <inheritdoc />
        protected override void Down(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.DropTable(
                name: "Note",
                schema: "CRM");

            migrationBuilder.DropIndex(
                name: "IX_Attachment_CampaignId",
                schema: "CRM",
                table: "Attachment");

            migrationBuilder.DropIndex(
                name: "IX_Attachment_CaseId",
                schema: "CRM",
                table: "Attachment");

            migrationBuilder.DropColumn(
                name: "CampaignId",
                schema: "CRM",
                table: "Attachment");

            migrationBuilder.DropColumn(
                name: "CaseId",
                schema: "CRM",
                table: "Attachment");

            migrationBuilder.DropColumn(
                name: "Content",
                schema: "CRM",
                table: "Attachment");
        }
    }
}
