using System;
using Microsoft.EntityFrameworkCore.Migrations;

#nullable disable

namespace CRM.Data.Migrations
{
    /// <inheritdoc />
    public partial class ConversationCaseOrderAndFacebook : Migration
    {
        /// <inheritdoc />
        protected override void Up(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.DropIndex(
                name: "UX_ChannelAccount_ChannelType_ExternalAccountId_Connected",
                schema: "CRM",
                table: "ChannelAccount");

            migrationBuilder.AddColumn<Guid>(
                name: "CaseId",
                schema: "CRM",
                table: "Conversation",
                type: "uniqueidentifier",
                nullable: true);

            migrationBuilder.AddColumn<Guid>(
                name: "OrderId",
                schema: "CRM",
                table: "Conversation",
                type: "uniqueidentifier",
                nullable: true);

            migrationBuilder.CreateIndex(
                name: "IX_Conversation_CaseId",
                schema: "CRM",
                table: "Conversation",
                column: "CaseId");

            migrationBuilder.CreateIndex(
                name: "IX_Conversation_OrderId",
                schema: "CRM",
                table: "Conversation",
                column: "OrderId");

            migrationBuilder.CreateIndex(
                name: "UX_ChannelAccount_ChannelType_ExternalAccountId_Connected",
                schema: "CRM",
                table: "ChannelAccount",
                columns: new[] { "ChannelType", "ExternalAccountId" },
                unique: true,
                filter: "[ExternalAccountId] IS NOT NULL AND [Status] = 'Connected' AND [ChannelType] IN ('WhatsApp', 'Instagram', 'Facebook')");

            migrationBuilder.AddForeignKey(
                name: "FK_Conversation_Case_CaseId",
                schema: "CRM",
                table: "Conversation",
                column: "CaseId",
                principalSchema: "CRM",
                principalTable: "Case",
                principalColumn: "Id");

            migrationBuilder.AddForeignKey(
                name: "FK_Conversation_Order_OrderId",
                schema: "CRM",
                table: "Conversation",
                column: "OrderId",
                principalSchema: "CRM",
                principalTable: "Order",
                principalColumn: "Id");
        }

        /// <inheritdoc />
        protected override void Down(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.DropForeignKey(
                name: "FK_Conversation_Case_CaseId",
                schema: "CRM",
                table: "Conversation");

            migrationBuilder.DropForeignKey(
                name: "FK_Conversation_Order_OrderId",
                schema: "CRM",
                table: "Conversation");

            migrationBuilder.DropIndex(
                name: "IX_Conversation_CaseId",
                schema: "CRM",
                table: "Conversation");

            migrationBuilder.DropIndex(
                name: "IX_Conversation_OrderId",
                schema: "CRM",
                table: "Conversation");

            migrationBuilder.DropIndex(
                name: "UX_ChannelAccount_ChannelType_ExternalAccountId_Connected",
                schema: "CRM",
                table: "ChannelAccount");

            migrationBuilder.DropColumn(
                name: "CaseId",
                schema: "CRM",
                table: "Conversation");

            migrationBuilder.DropColumn(
                name: "OrderId",
                schema: "CRM",
                table: "Conversation");

            migrationBuilder.CreateIndex(
                name: "UX_ChannelAccount_ChannelType_ExternalAccountId_Connected",
                schema: "CRM",
                table: "ChannelAccount",
                columns: new[] { "ChannelType", "ExternalAccountId" },
                unique: true,
                filter: "[ExternalAccountId] IS NOT NULL AND [Status] = 'Connected' AND [ChannelType] IN ('WhatsApp', 'Instagram')");
        }
    }
}
