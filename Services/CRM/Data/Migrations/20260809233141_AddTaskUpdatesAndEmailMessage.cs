using System;
using Microsoft.EntityFrameworkCore.Migrations;

#nullable disable

namespace CRM.Data.Migrations
{
    /// <inheritdoc />
    public partial class AddTaskUpdatesAndEmailMessage : Migration
    {
        /// <inheritdoc />
        protected override void Up(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.AddColumn<Guid>(
                name: "AccountId",
                schema: "CRM",
                table: "Task",
                type: "uniqueidentifier",
                nullable: true);

            migrationBuilder.AddColumn<string>(
                name: "CallDisposition",
                schema: "CRM",
                table: "Task",
                type: "nvarchar(max)",
                nullable: true);

            migrationBuilder.AddColumn<DateTime>(
                name: "CompletedDateTime",
                schema: "CRM",
                table: "Task",
                type: "datetime2",
                nullable: true);

            migrationBuilder.AddColumn<Guid>(
                name: "ContactId",
                schema: "CRM",
                table: "Task",
                type: "uniqueidentifier",
                nullable: true);

            migrationBuilder.AddColumn<Guid>(
                name: "LeadId",
                schema: "CRM",
                table: "Task",
                type: "uniqueidentifier",
                nullable: true);

            migrationBuilder.AddColumn<Guid>(
                name: "OpportunityId",
                schema: "CRM",
                table: "Task",
                type: "uniqueidentifier",
                nullable: true);

            migrationBuilder.AddColumn<string>(
                name: "Status",
                schema: "CRM",
                table: "Task",
                type: "nvarchar(max)",
                nullable: false,
                defaultValue: "");

            migrationBuilder.CreateTable(
                name: "EmailMessage",
                schema: "CRM",
                columns: table => new
                {
                    Id = table.Column<Guid>(type: "uniqueidentifier", nullable: false),
                    Subject = table.Column<string>(type: "nvarchar(250)", maxLength: 250, nullable: false),
                    Body = table.Column<string>(type: "nvarchar(4000)", maxLength: 4000, nullable: true),
                    FromAddress = table.Column<string>(type: "nvarchar(max)", nullable: true),
                    ToAddress = table.Column<string>(type: "nvarchar(max)", nullable: true),
                    CcAddress = table.Column<string>(type: "nvarchar(max)", nullable: true),
                    Status = table.Column<string>(type: "nvarchar(max)", nullable: false),
                    SentDateTime = table.Column<DateTime>(type: "datetime2", nullable: true),
                    LeadId = table.Column<Guid>(type: "uniqueidentifier", nullable: true),
                    ContactId = table.Column<Guid>(type: "uniqueidentifier", nullable: true),
                    AccountId = table.Column<Guid>(type: "uniqueidentifier", nullable: true),
                    OpportunityId = table.Column<Guid>(type: "uniqueidentifier", nullable: true),
                    CreatedAt = table.Column<DateTime>(type: "datetime2", nullable: false),
                    CreatedBy = table.Column<string>(type: "nvarchar(250)", maxLength: 250, nullable: false),
                    LastModified = table.Column<DateTime>(type: "datetime2", nullable: true),
                    LastModifiedBy = table.Column<string>(type: "nvarchar(250)", maxLength: 250, nullable: true),
                    TenantId = table.Column<string>(type: "nvarchar(250)", maxLength: 250, nullable: false)
                },
                constraints: table =>
                {
                    table.PrimaryKey("PK_EmailMessage", x => x.Id);
                    table.ForeignKey(
                        name: "FK_EmailMessage_Account_AccountId",
                        column: x => x.AccountId,
                        principalSchema: "CRM",
                        principalTable: "Account",
                        principalColumn: "Id");
                    table.ForeignKey(
                        name: "FK_EmailMessage_Contact_ContactId",
                        column: x => x.ContactId,
                        principalSchema: "CRM",
                        principalTable: "Contact",
                        principalColumn: "Id");
                    table.ForeignKey(
                        name: "FK_EmailMessage_Lead_LeadId",
                        column: x => x.LeadId,
                        principalSchema: "CRM",
                        principalTable: "Lead",
                        principalColumn: "Id");
                    table.ForeignKey(
                        name: "FK_EmailMessage_Opportunity_OpportunityId",
                        column: x => x.OpportunityId,
                        principalSchema: "CRM",
                        principalTable: "Opportunity",
                        principalColumn: "Id");
                });

            migrationBuilder.CreateIndex(
                name: "IX_Task_AccountId",
                schema: "CRM",
                table: "Task",
                column: "AccountId");

            migrationBuilder.CreateIndex(
                name: "IX_Task_ContactId",
                schema: "CRM",
                table: "Task",
                column: "ContactId");

            migrationBuilder.CreateIndex(
                name: "IX_Task_LeadId",
                schema: "CRM",
                table: "Task",
                column: "LeadId");

            migrationBuilder.CreateIndex(
                name: "IX_Task_OpportunityId",
                schema: "CRM",
                table: "Task",
                column: "OpportunityId");

            migrationBuilder.CreateIndex(
                name: "IX_EmailMessage_AccountId",
                schema: "CRM",
                table: "EmailMessage",
                column: "AccountId");

            migrationBuilder.CreateIndex(
                name: "IX_EmailMessage_ContactId",
                schema: "CRM",
                table: "EmailMessage",
                column: "ContactId");

            migrationBuilder.CreateIndex(
                name: "IX_EmailMessage_LeadId",
                schema: "CRM",
                table: "EmailMessage",
                column: "LeadId");

            migrationBuilder.CreateIndex(
                name: "IX_EmailMessage_OpportunityId",
                schema: "CRM",
                table: "EmailMessage",
                column: "OpportunityId");

            migrationBuilder.CreateIndex(
                name: "IX_EmailMessage_TenantId",
                schema: "CRM",
                table: "EmailMessage",
                column: "TenantId");

            migrationBuilder.AddForeignKey(
                name: "FK_Task_Account_AccountId",
                schema: "CRM",
                table: "Task",
                column: "AccountId",
                principalSchema: "CRM",
                principalTable: "Account",
                principalColumn: "Id");

            migrationBuilder.AddForeignKey(
                name: "FK_Task_Contact_ContactId",
                schema: "CRM",
                table: "Task",
                column: "ContactId",
                principalSchema: "CRM",
                principalTable: "Contact",
                principalColumn: "Id");

            migrationBuilder.AddForeignKey(
                name: "FK_Task_Lead_LeadId",
                schema: "CRM",
                table: "Task",
                column: "LeadId",
                principalSchema: "CRM",
                principalTable: "Lead",
                principalColumn: "Id");

            migrationBuilder.AddForeignKey(
                name: "FK_Task_Opportunity_OpportunityId",
                schema: "CRM",
                table: "Task",
                column: "OpportunityId",
                principalSchema: "CRM",
                principalTable: "Opportunity",
                principalColumn: "Id");
        }

        /// <inheritdoc />
        protected override void Down(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.DropForeignKey(
                name: "FK_Task_Account_AccountId",
                schema: "CRM",
                table: "Task");

            migrationBuilder.DropForeignKey(
                name: "FK_Task_Contact_ContactId",
                schema: "CRM",
                table: "Task");

            migrationBuilder.DropForeignKey(
                name: "FK_Task_Lead_LeadId",
                schema: "CRM",
                table: "Task");

            migrationBuilder.DropForeignKey(
                name: "FK_Task_Opportunity_OpportunityId",
                schema: "CRM",
                table: "Task");

            migrationBuilder.DropTable(
                name: "EmailMessage",
                schema: "CRM");

            migrationBuilder.DropIndex(
                name: "IX_Task_AccountId",
                schema: "CRM",
                table: "Task");

            migrationBuilder.DropIndex(
                name: "IX_Task_ContactId",
                schema: "CRM",
                table: "Task");

            migrationBuilder.DropIndex(
                name: "IX_Task_LeadId",
                schema: "CRM",
                table: "Task");

            migrationBuilder.DropIndex(
                name: "IX_Task_OpportunityId",
                schema: "CRM",
                table: "Task");

            migrationBuilder.DropColumn(
                name: "AccountId",
                schema: "CRM",
                table: "Task");

            migrationBuilder.DropColumn(
                name: "CallDisposition",
                schema: "CRM",
                table: "Task");

            migrationBuilder.DropColumn(
                name: "CompletedDateTime",
                schema: "CRM",
                table: "Task");

            migrationBuilder.DropColumn(
                name: "ContactId",
                schema: "CRM",
                table: "Task");

            migrationBuilder.DropColumn(
                name: "LeadId",
                schema: "CRM",
                table: "Task");

            migrationBuilder.DropColumn(
                name: "OpportunityId",
                schema: "CRM",
                table: "Task");

            migrationBuilder.DropColumn(
                name: "Status",
                schema: "CRM",
                table: "Task");
        }
    }
}
