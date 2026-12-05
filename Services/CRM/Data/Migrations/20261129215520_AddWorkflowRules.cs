using System;
using Microsoft.EntityFrameworkCore.Migrations;

#nullable disable

namespace CRM.Data.Migrations
{
    /// <inheritdoc />
    public partial class AddWorkflowRules : Migration
    {
        /// <inheritdoc />
        protected override void Up(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.AddColumn<Guid>(
                name: "ConversationId",
                schema: "CRM",
                table: "Task",
                type: "uniqueidentifier",
                nullable: true);

            migrationBuilder.AddColumn<Guid>(
                name: "WorkflowRuleId",
                schema: "CRM",
                table: "ConversationMessage",
                type: "uniqueidentifier",
                nullable: true);

            migrationBuilder.CreateTable(
                name: "WorkflowExecutionLog",
                schema: "CRM",
                columns: table => new
                {
                    Id = table.Column<Guid>(type: "uniqueidentifier", nullable: false),
                    RuleId = table.Column<Guid>(type: "uniqueidentifier", nullable: false),
                    RuleName = table.Column<string>(type: "nvarchar(100)", maxLength: 100, nullable: false),
                    Trigger = table.Column<string>(type: "nvarchar(40)", maxLength: 40, nullable: false),
                    Action = table.Column<string>(type: "nvarchar(40)", maxLength: 40, nullable: false),
                    EntityType = table.Column<string>(type: "nvarchar(40)", maxLength: 40, nullable: false),
                    EntityId = table.Column<Guid>(type: "uniqueidentifier", nullable: false),
                    Status = table.Column<string>(type: "nvarchar(20)", maxLength: 20, nullable: false),
                    Summary = table.Column<string>(type: "nvarchar(500)", maxLength: 500, nullable: false),
                    TenantId = table.Column<string>(type: "nvarchar(250)", maxLength: 250, nullable: false),
                    CreatedAt = table.Column<DateTime>(type: "datetime2", nullable: false),
                    CreatedBy = table.Column<string>(type: "nvarchar(250)", maxLength: 250, nullable: false),
                    LastModified = table.Column<DateTime>(type: "datetime2", nullable: true),
                    LastModifiedBy = table.Column<string>(type: "nvarchar(250)", maxLength: 250, nullable: true)
                },
                constraints: table =>
                {
                    table.PrimaryKey("PK_WorkflowExecutionLog", x => x.Id);
                });

            migrationBuilder.CreateTable(
                name: "WorkflowRule",
                schema: "CRM",
                columns: table => new
                {
                    Id = table.Column<Guid>(type: "uniqueidentifier", nullable: false),
                    Name = table.Column<string>(type: "nvarchar(100)", maxLength: 100, nullable: false),
                    IsEnabled = table.Column<bool>(type: "bit", nullable: false, defaultValue: true),
                    Trigger = table.Column<string>(type: "nvarchar(40)", maxLength: 40, nullable: false),
                    Conditions = table.Column<string>(type: "nvarchar(4000)", maxLength: 4000, nullable: false),
                    Action = table.Column<string>(type: "nvarchar(40)", maxLength: 40, nullable: false),
                    ActionConfig = table.Column<string>(type: "nvarchar(4000)", maxLength: 4000, nullable: false),
                    ExecutionOrder = table.Column<int>(type: "int", nullable: false),
                    LastAssignedUserId = table.Column<string>(type: "nvarchar(250)", maxLength: 250, nullable: true),
                    TenantId = table.Column<string>(type: "nvarchar(250)", maxLength: 250, nullable: false),
                    CreatedAt = table.Column<DateTime>(type: "datetime2", nullable: false),
                    CreatedBy = table.Column<string>(type: "nvarchar(250)", maxLength: 250, nullable: false),
                    LastModified = table.Column<DateTime>(type: "datetime2", nullable: true),
                    LastModifiedBy = table.Column<string>(type: "nvarchar(250)", maxLength: 250, nullable: true)
                },
                constraints: table =>
                {
                    table.PrimaryKey("PK_WorkflowRule", x => x.Id);
                });

            migrationBuilder.CreateIndex(
                name: "IX_Task_ConversationId",
                schema: "CRM",
                table: "Task",
                column: "ConversationId");

            migrationBuilder.CreateIndex(
                name: "IX_WorkflowExecutionLog_TenantId",
                schema: "CRM",
                table: "WorkflowExecutionLog",
                column: "TenantId");

            migrationBuilder.CreateIndex(
                name: "IX_WorkflowExecutionLog_TenantId_CreatedAt",
                schema: "CRM",
                table: "WorkflowExecutionLog",
                columns: new[] { "TenantId", "CreatedAt" });

            migrationBuilder.CreateIndex(
                name: "IX_WorkflowExecutionLog_TenantId_RuleId_CreatedAt",
                schema: "CRM",
                table: "WorkflowExecutionLog",
                columns: new[] { "TenantId", "RuleId", "CreatedAt" });

            migrationBuilder.CreateIndex(
                name: "IX_WorkflowRule_TenantId",
                schema: "CRM",
                table: "WorkflowRule",
                column: "TenantId");

            migrationBuilder.CreateIndex(
                name: "IX_WorkflowRule_TenantId_Trigger_IsEnabled_ExecutionOrder",
                schema: "CRM",
                table: "WorkflowRule",
                columns: new[] { "TenantId", "Trigger", "IsEnabled", "ExecutionOrder" });
        }

        /// <inheritdoc />
        protected override void Down(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.DropTable(
                name: "WorkflowExecutionLog",
                schema: "CRM");

            migrationBuilder.DropTable(
                name: "WorkflowRule",
                schema: "CRM");

            migrationBuilder.DropIndex(
                name: "IX_Task_ConversationId",
                schema: "CRM",
                table: "Task");

            migrationBuilder.DropColumn(
                name: "ConversationId",
                schema: "CRM",
                table: "Task");

            migrationBuilder.DropColumn(
                name: "WorkflowRuleId",
                schema: "CRM",
                table: "ConversationMessage");
        }
    }
}
