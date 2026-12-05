using System;
using Microsoft.EntityFrameworkCore.Migrations;

#nullable disable

namespace CRM.Data.Migrations
{
    /// <inheritdoc />
    public partial class AddConversationMessageSendQueue : Migration
    {
        /// <inheritdoc />
        protected override void Up(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.DropIndex(
                name: "IX_ConversationMessage_TenantId_Queued",
                schema: "CRM",
                table: "ConversationMessage");

            migrationBuilder.AddColumn<DateTime>(
                name: "NextAttemptAt",
                schema: "CRM",
                table: "ConversationMessage",
                type: "datetime2",
                nullable: true);

            migrationBuilder.AddColumn<int>(
                name: "SendAttempts",
                schema: "CRM",
                table: "ConversationMessage",
                type: "int",
                nullable: false,
                defaultValue: 0);

            // Replies queued before the dispatcher existed: due now, so the sweep sends them.
            migrationBuilder.Sql(
                "UPDATE [CRM].[ConversationMessage] SET [NextAttemptAt] = [CreatedAt] " +
                "WHERE [Direction] = 'Outbound' AND [DeliveryStatus] = 'Queued' AND [NextAttemptAt] IS NULL;");

            migrationBuilder.CreateIndex(
                name: "IX_ConversationMessage_TenantId_SendQueue",
                schema: "CRM",
                table: "ConversationMessage",
                columns: new[] { "TenantId", "NextAttemptAt" },
                filter: "[DeliveryStatus] IN ('Queued', 'Failed') AND [NextAttemptAt] IS NOT NULL");
        }

        /// <inheritdoc />
        protected override void Down(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.DropIndex(
                name: "IX_ConversationMessage_TenantId_SendQueue",
                schema: "CRM",
                table: "ConversationMessage");

            migrationBuilder.DropColumn(
                name: "NextAttemptAt",
                schema: "CRM",
                table: "ConversationMessage");

            migrationBuilder.DropColumn(
                name: "SendAttempts",
                schema: "CRM",
                table: "ConversationMessage");

            migrationBuilder.CreateIndex(
                name: "IX_ConversationMessage_TenantId_Queued",
                schema: "CRM",
                table: "ConversationMessage",
                columns: new[] { "TenantId", "DeliveryStatus" },
                filter: "[DeliveryStatus] = 'Queued'");
        }
    }
}
