using System;
using Microsoft.EntityFrameworkCore.Migrations;

#nullable disable

namespace CRM.Data.Migrations
{
    /// <inheritdoc />
    public partial class ActivityLocationRelatedAndReminders : Migration
    {
        /// <inheritdoc />
        protected override void Up(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.AddColumn<Guid>(
                name: "ContractId",
                schema: "CRM",
                table: "Task",
                type: "uniqueidentifier",
                nullable: true);

            migrationBuilder.AddColumn<DateTime>(
                name: "ReminderAt",
                schema: "CRM",
                table: "Task",
                type: "datetime2",
                nullable: true);

            migrationBuilder.AddColumn<int>(
                name: "ReminderMinutesBefore",
                schema: "CRM",
                table: "Task",
                type: "int",
                nullable: true);

            migrationBuilder.AddColumn<DateTime>(
                name: "ReminderSentAt",
                schema: "CRM",
                table: "Task",
                type: "datetime2",
                nullable: true);

            migrationBuilder.AddColumn<Guid>(
                name: "CaseId",
                schema: "CRM",
                table: "Activity",
                type: "uniqueidentifier",
                nullable: true);

            migrationBuilder.AddColumn<Guid>(
                name: "ContractId",
                schema: "CRM",
                table: "Activity",
                type: "uniqueidentifier",
                nullable: true);

            migrationBuilder.AddColumn<string>(
                name: "Location",
                schema: "CRM",
                table: "Activity",
                type: "nvarchar(255)",
                maxLength: 255,
                nullable: true);

            migrationBuilder.AddColumn<DateTime>(
                name: "ReminderAt",
                schema: "CRM",
                table: "Activity",
                type: "datetime2",
                nullable: true);

            migrationBuilder.AddColumn<int>(
                name: "ReminderMinutesBefore",
                schema: "CRM",
                table: "Activity",
                type: "int",
                nullable: true);

            migrationBuilder.AddColumn<DateTime>(
                name: "ReminderSentAt",
                schema: "CRM",
                table: "Activity",
                type: "datetime2",
                nullable: true);

            migrationBuilder.CreateIndex(
                name: "IX_Task_ContractId",
                schema: "CRM",
                table: "Task",
                column: "ContractId");

            migrationBuilder.CreateIndex(
                name: "IX_Task_ReminderAt_ReminderSentAt",
                schema: "CRM",
                table: "Task",
                columns: new[] { "ReminderAt", "ReminderSentAt" });

            migrationBuilder.CreateIndex(
                name: "IX_Activity_CaseId",
                schema: "CRM",
                table: "Activity",
                column: "CaseId");

            migrationBuilder.CreateIndex(
                name: "IX_Activity_ContractId",
                schema: "CRM",
                table: "Activity",
                column: "ContractId");

            migrationBuilder.CreateIndex(
                name: "IX_Activity_ReminderAt_ReminderSentAt",
                schema: "CRM",
                table: "Activity",
                columns: new[] { "ReminderAt", "ReminderSentAt" });
        }

        /// <inheritdoc />
        protected override void Down(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.DropIndex(
                name: "IX_Task_ContractId",
                schema: "CRM",
                table: "Task");

            migrationBuilder.DropIndex(
                name: "IX_Task_ReminderAt_ReminderSentAt",
                schema: "CRM",
                table: "Task");

            migrationBuilder.DropIndex(
                name: "IX_Activity_CaseId",
                schema: "CRM",
                table: "Activity");

            migrationBuilder.DropIndex(
                name: "IX_Activity_ContractId",
                schema: "CRM",
                table: "Activity");

            migrationBuilder.DropIndex(
                name: "IX_Activity_ReminderAt_ReminderSentAt",
                schema: "CRM",
                table: "Activity");

            migrationBuilder.DropColumn(
                name: "ContractId",
                schema: "CRM",
                table: "Task");

            migrationBuilder.DropColumn(
                name: "ReminderAt",
                schema: "CRM",
                table: "Task");

            migrationBuilder.DropColumn(
                name: "ReminderMinutesBefore",
                schema: "CRM",
                table: "Task");

            migrationBuilder.DropColumn(
                name: "ReminderSentAt",
                schema: "CRM",
                table: "Task");

            migrationBuilder.DropColumn(
                name: "CaseId",
                schema: "CRM",
                table: "Activity");

            migrationBuilder.DropColumn(
                name: "ContractId",
                schema: "CRM",
                table: "Activity");

            migrationBuilder.DropColumn(
                name: "Location",
                schema: "CRM",
                table: "Activity");

            migrationBuilder.DropColumn(
                name: "ReminderAt",
                schema: "CRM",
                table: "Activity");

            migrationBuilder.DropColumn(
                name: "ReminderMinutesBefore",
                schema: "CRM",
                table: "Activity");

            migrationBuilder.DropColumn(
                name: "ReminderSentAt",
                schema: "CRM",
                table: "Activity");
        }
    }
}
