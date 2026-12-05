using System;
using Microsoft.EntityFrameworkCore.Migrations;

#nullable disable

namespace CRM.Data.Migrations
{
    /// <inheritdoc />
    public partial class AddChannelWebhookIngestion : Migration
    {
        /// <inheritdoc />
        protected override void Up(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.AddColumn<int>(
                name: "Attempts",
                schema: "CRM",
                table: "WebhookDelivery",
                type: "int",
                nullable: false,
                defaultValue: 0);

            migrationBuilder.AddColumn<string>(
                name: "Error",
                schema: "CRM",
                table: "WebhookDelivery",
                type: "nvarchar(1000)",
                maxLength: 1000,
                nullable: true);

            migrationBuilder.AddColumn<DateTime>(
                name: "ProcessedAt",
                schema: "CRM",
                table: "WebhookDelivery",
                type: "datetime2",
                nullable: true);

            migrationBuilder.AddColumn<Guid>(
                name: "WebhookEndpointId",
                schema: "CRM",
                table: "ChannelAccount",
                type: "uniqueidentifier",
                nullable: true);

            migrationBuilder.CreateIndex(
                name: "IX_WebhookDelivery_TenantId_Pending",
                schema: "CRM",
                table: "WebhookDelivery",
                columns: new[] { "TenantId", "Status", "ReceivedAt" },
                filter: "[Status] IN ('Received', 'Failed')");

            migrationBuilder.CreateIndex(
                name: "UX_ChannelAccount_WebhookEndpointId",
                schema: "CRM",
                table: "ChannelAccount",
                column: "WebhookEndpointId",
                unique: true,
                filter: "[WebhookEndpointId] IS NOT NULL");
        }

        /// <inheritdoc />
        protected override void Down(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.DropIndex(
                name: "IX_WebhookDelivery_TenantId_Pending",
                schema: "CRM",
                table: "WebhookDelivery");

            migrationBuilder.DropIndex(
                name: "UX_ChannelAccount_WebhookEndpointId",
                schema: "CRM",
                table: "ChannelAccount");

            migrationBuilder.DropColumn(
                name: "Attempts",
                schema: "CRM",
                table: "WebhookDelivery");

            migrationBuilder.DropColumn(
                name: "Error",
                schema: "CRM",
                table: "WebhookDelivery");

            migrationBuilder.DropColumn(
                name: "ProcessedAt",
                schema: "CRM",
                table: "WebhookDelivery");

            migrationBuilder.DropColumn(
                name: "WebhookEndpointId",
                schema: "CRM",
                table: "ChannelAccount");
        }
    }
}
